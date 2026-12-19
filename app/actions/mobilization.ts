"use server";

/**
 * Suite de mobilisation : pétitions publiques, événements avec inscription,
 * tâches de suivi et registre partagé des soutiens. Les actions publiques sont
 * limitées en fréquence.
 */

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { can } from "@/lib/constants";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { getEventRsvpPage } from "@/lib/event-rsvps";
import { upsertSupporter } from "@/lib/supporters";
import { verifyTurnstileToken } from "@/lib/turnstile";

// Limites strictes contre le gonflement de la base par les formulaires publics.
const MAX_NAME = 80;
const MAX_CITY = 80;

// ── Petitions ────────────────────────────────────────────────────────────────

const petitionSchema = z.object({
  title: z.string().min(4, "Titre requis").max(160),
  description: z.string().min(20, "Description trop courte (20 caractères min.)").max(4000),
  goal: z.coerce.number().int().min(10).max(1_000_000),
});

export async function savePetitionAction(
  _prev: unknown,
  formData: FormData,
): Promise<{ error?: string; ok?: boolean }> {
  const session = await getSession();
  if (!session) return { error: "Non authentifié" };
  if (!can(session.role, "email:send")) return { error: "Permission refusée" };

  const campaignId = String(formData.get("campaignId") ?? "");
  const parsed = petitionSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success)
    return { error: parsed.error.issues[0]?.message ?? "Données invalides" };

  const campaign = await db.campaign.findFirst({
    where: { id: campaignId, workspaceId: session.workspaceId },
    select: { id: true },
  });
  if (!campaign) return { error: "Campagne introuvable" };

  await db.petition.upsert({
    where: { campaignId },
    create: { ...parsed.data, workspaceId: session.workspaceId, campaignId },
    update: {
      title: parsed.data.title,
      description: parsed.data.description,
      goal: parsed.data.goal,
    },
  });
  revalidatePath(`/campaigns/${campaignId}/mobilization`);
  return { ok: true };
}

export async function togglePetitionPublishAction(petitionId: string) {
  const session = await getSession();
  if (!session) throw new Error("Non authentifié");
  if (!can(session.role, "email:send")) throw new Error("Permission refusée");
  const petition = await db.petition.findFirst({
    where: { id: petitionId, workspaceId: session.workspaceId },
  });
  if (!petition) throw new Error("Pétition introuvable");
  await db.petition.update({
    where: { id: petitionId },
    data: { isPublished: !petition.isPublished },
  });
  revalidatePath(`/campaigns/${petition.campaignId}/mobilization`);
}

export async function citizenSignAction(input: {
  campaignSlug: string;
  workspaceSlug: string;
  name: string;
  email: string;
  city?: string;
  turnstileToken?: string;
}): Promise<
  | { ok: true; count: number }
  | { error: string }
> {
  const name = input.name.trim().slice(0, MAX_NAME);
  const email = input.email.trim().toLowerCase().slice(0, 200);
  const city = input.city?.trim().slice(0, MAX_CITY);
  if (name.length < 2) return { error: "Votre nom est requis." };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    return { error: "Adresse email invalide." };
  const captcha = await verifyTurnstileToken(input.turnstileToken, {
    expectedAction: "petition-signature",
  });
  if (!captcha.ok) return { error: captcha.error };

  // Anti-abuse: 10 signatures per minute per IP
  const rl = rateLimit(`petition-sign:${await clientIp()}`, 10);
  if (!rl.allowed)
    return { error: `Trop de tentatives. Réessayez dans ${rl.retryAfterSec}s.` };

  const petition = await db.petition.findFirst({
    where: {
      isPublished: true,
      campaign: {
        slug: input.campaignSlug,
        isPublished: true,
        status: { notIn: ["ARCHIVED", "LOST"] },
        workspace: { slug: input.workspaceSlug },
      },
    },
    select: { id: true, workspaceId: true },
  });
  if (!petition) return { error: "Pétition introuvable ou non publiée." };

  // Une signature existante n'est jamais réécrite : sinon quiconque connaît
  // l'email d'un signataire pourrait modifier son nom affiché publiquement.
  await db.petitionSignature.upsert({
    where: { petitionId_email: { petitionId: petition.id, email } },
    create: { petitionId: petition.id, name, email, city: city || null },
    update: {},
  });

  await upsertSupporter({
    email,
    name,
    city: city || undefined,
    workspaceId: petition.workspaceId,
    source: "petition",
  });
  const count = await db.petitionSignature.count({ where: { petitionId: petition.id } });
  return { ok: true, count };
}

// ── Events ───────────────────────────────────────────────────────────────────

export async function createEventAction(
  _prev: unknown,
  formData: FormData,
): Promise<{ error?: string; ok?: boolean }> {
  const session = await getSession();
  if (!session) return { error: "Non authentifié" };
  if (!can(session.role, "campaign:create")) return { error: "Permission refusée" };

  const title = String(formData.get("title") ?? "").trim();
  const description = String(formData.get("description") ?? "").trim();
  const location = String(formData.get("location") ?? "").trim();
  const startsAtRaw = String(formData.get("startsAt") ?? "");
  const durationH = Number(formData.get("durationHours") ?? "2");
  if (title.length < 3 || title.length > 200) return { error: "Le titre doit contenir entre 3 et 200 caractères." };
  if (description.length > 4000 || location.length > 200) return { error: "Description ou lieu trop long." };
  if (!Number.isFinite(durationH) || durationH < 0.5) return { error: "La durée doit être un nombre d’heures supérieur ou égal à 0,5." };
  if (!startsAtRaw) return { error: "Date et heure requises" };
  const startsAt = new Date(startsAtRaw);
  const endsAt = new Date(startsAt.getTime() + durationH * 3600 * 1000);
  if (!Number.isFinite(startsAt.getTime()) || !Number.isFinite(endsAt.getTime())) return { error: "Date invalide" };

  await db.event.create({
    data: {
      workspaceId: session.workspaceId,
      title,
      description: description || null,
      location: location || null,
      startsAt,
      endsAt,
    },
  });
  revalidatePath("/events");
  return { ok: true };
}

export async function toggleEventPublishAction(eventId: string) {
  const session = await getSession();
  if (!session) throw new Error("Non authentifié");
  if (!can(session.role, "campaign:create")) throw new Error("Permission refusée");
  const event = await db.event.findFirst({
    where: { id: eventId, workspaceId: session.workspaceId },
  });
  if (!event) throw new Error("Événement introuvable");
  await db.event.update({
    where: { id: eventId },
    data: { isPublished: !event.isPublished },
  });
  revalidatePath("/events");
  revalidatePath(`/e/${event.id}`);
}

export async function deleteEventAction(eventId: string) {
  const session = await getSession();
  if (!session) throw new Error("Non authentifié");
  if (!can(session.role, "campaign:delete")) throw new Error("Permission refusée");
  await db.event.deleteMany({
    where: { id: eventId, workspaceId: session.workspaceId },
  });
  revalidatePath("/events");
}

/**
 * Liste paginée des inscriptions d'un événement, réservée aux rôles qui voient
 * les participants (les mêmes que l'aperçu du répertoire). Lecture seule.
 */
export async function listEventRsvpsAction(eventId: string, page: number, filter?: string) {
  const session = await getSession();
  if (!session) return { error: "Non authentifié" as const };
  if (!can(session.role, "campaign:create") && !can(session.role, "campaign:delete"))
    return { error: "Permission refusée" as const };
  const event = await db.event.findFirst({
    where: { id: eventId, workspaceId: session.workspaceId },
    select: { id: true, title: true },
  });
  if (!event) return { error: "Événement introuvable" as const };
  const page_data = await getEventRsvpPage(session.workspaceId, eventId, page, filter);
  return { ok: true as const, eventTitle: event.title, ...page_data };
}

export async function rsvpEventAction(input: {
  eventId: string;
  name: string;
  email: string;
  response: "YES" | "NO" | "MAYBE";
}): Promise<{ ok?: boolean; error?: string }> {
  // Anti-abuse: 10 RSVPs per minute per IP.
  const rl = rateLimit(`rsvp:${await clientIp()}`, 10);
  if (!rl.allowed)
    return { error: `Trop de tentatives. Réessayez dans ${rl.retryAfterSec}s.` };

  const name = input.name.trim().slice(0, MAX_NAME);
  const email = input.email.trim().toLowerCase().slice(0, 200);
  if (name.length < 2) return { error: "Nom requis." };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    return { error: "Email invalide." };
  const response =
    input.response === "NO" || input.response === "MAYBE" ? input.response : "YES";
  const event = await db.event.findFirst({
    where: { id: input.eventId, isPublished: true, startsAt: { gt: new Date() } },
  });
  if (!event) return { error: "Les inscriptions à cet événement sont fermées." };
  await db.eventRsvp.upsert({
    where: { eventId_email: { eventId: input.eventId, email } },
    create: { eventId: input.eventId, name, email, response },
    update: { name, response },
  });

  await upsertSupporter({
    email,
    name,
    workspaceId: event.workspaceId,
    source: "event",
  });
  return { ok: true };
}

// ── Tasks / follow-ups ───────────────────────────────────────────────────────

export async function getTaskFormOptionsAction() {
  const session = await getSession();
  if (!session) throw new Error("Non authentifié");
  if (!can(session.role, "task:edit")) throw new Error("Permission refusée");
  const [members, contacts] = await Promise.all([
    db.membership.findMany({
      where: { workspaceId: session.workspaceId },
      select: { user: { select: { id: true, name: true } } },
      orderBy: { createdAt: "asc" },
    }),
    db.contact.findMany({
      where: { workspaceId: session.workspaceId },
      orderBy: [{ lastName: "asc" }, { firstName: "asc" }, { id: "asc" }],
      select: { id: true, firstName: true, lastName: true },
      take: 500,
    }),
  ]);
  return {
    members: members.map(({ user }) => ({ userId: user.id, name: user.name })),
    contacts: contacts.map((contact) => ({
      id: contact.id,
      name: `${contact.firstName} ${contact.lastName}`,
    })),
  };
}

export async function createTaskAction(
  _prev: unknown,
  formData: FormData,
): Promise<{ error?: string; ok?: boolean }> {
  const session = await getSession();
  if (!session) return { error: "Non authentifié" };
  if (!can(session.role, "task:edit")) return { error: "Permission refusée" };

  const title = String(formData.get("title") ?? "").trim();
  const notes = String(formData.get("notes") ?? "").trim();
  const contactId = String(formData.get("contactId") ?? "");
  const dueDateRaw = String(formData.get("dueDate") ?? "");
  const assignedToId = String(formData.get("assignedToId") ?? "");
  if (title.length < 3 || title.length > 200) return { error: "L’intitulé doit contenir entre 3 et 200 caractères." };
  if (notes.length > 4000) return { error: "Les notes sont limitées à 4 000 caractères." };
  if (contactId.length > 128 || assignedToId.length > 128) return { error: "Contact ou membre invalide." };
  const dueDate = dueDateRaw ? new Date(dueDateRaw) : null;
  if (dueDate && (!/^\d{4}-\d{2}-\d{2}$/.test(dueDateRaw)
    || !Number.isFinite(dueDate.getTime())
    || dueDate.toISOString().slice(0, 10) !== dueDateRaw)) {
    return { error: "Échéance invalide." };
  }

  const [contact, assignedMembership] = await Promise.all([
    contactId
      ? db.contact.findFirst({ where: { id: contactId, workspaceId: session.workspaceId }, select: { id: true } })
      : null,
    assignedToId
      ? db.membership.findFirst({ where: { userId: assignedToId, workspaceId: session.workspaceId }, select: { userId: true } })
      : null,
  ]);
  if (contactId && !contact) return { error: "Contact introuvable" };
  if (assignedToId && !assignedMembership) return { error: "Membre introuvable" };

  await db.task.create({
    data: {
      workspaceId: session.workspaceId,
      title,
      notes: notes || null,
      contactId: contactId || null,
      assignedToId: assignedToId || session.user.id,
      createdById: session.user.id,
      dueDate,
    },
  });
  revalidatePath("/tasks");
  return { ok: true };
}

export async function toggleTaskDoneAction(taskId: string, done: boolean) {
  const session = await getSession();
  if (!session) throw new Error("Non authentifié");
  if (!can(session.role, "task:edit")) throw new Error("Permission refusée");
  if (typeof taskId !== "string" || !taskId || taskId.length > 128 || typeof done !== "boolean") {
    throw new Error("Tâche invalide");
  }
  const result = await db.task.updateMany({
    where: { id: taskId, workspaceId: session.workspaceId },
    data: { done },
  });
  if (!result.count) throw new Error("Tâche introuvable");
  revalidatePath("/tasks");
}

export async function deleteTaskAction(taskId: string) {
  const session = await getSession();
  if (!session) throw new Error("Non authentifié");
  if (!can(session.role, "task:delete")) throw new Error("Permission refusée");
  if (typeof taskId !== "string" || !taskId || taskId.length > 128) {
    throw new Error("Tâche invalide");
  }
  const result = await db.task.deleteMany({
    where: { id: taskId, workspaceId: session.workspaceId },
  });
  if (!result.count) throw new Error("Tâche introuvable");
  revalidatePath("/tasks");
}

// ── Segmentation des soutiens par étiquettes ──────────────────────────────────

export async function setSupporterTagsAction(input: {
  supporterId: string;
  tags: string[];
}): Promise<{ ok?: boolean; error?: string }> {
  const session = await getSession();
  if (!session) return { error: "Non authentifié" };
  // Seuls les rôles opérationnels gèrent la base des soutiens.
  if (!can(session.role, "contact:create")) return { error: "Permission refusée" };

  const supporter = await db.supporter.findFirst({
    where: {
      id: input.supporterId,
      workspaceId: session.workspaceId,
    },
  });
  if (!supporter) return { error: "Soutien introuvable." };

  // Nettoie, déduplique et limite à douze tags de vingt-quatre caractères.
  const tags = [
    ...new Set(
      input.tags
        .map((t) => t.trim().slice(0, 24))
        .filter((t) => t.length > 0),
    ),
  ].slice(0, 12);

  await db.supporter.update({
    where: { id: supporter.id },
    data: { tags: tags.length ? tags.join(",") : null },
  });
  revalidatePath("/supporters");
  return { ok: true };
}
