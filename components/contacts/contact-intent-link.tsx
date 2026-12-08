"use client";

import { useState, type ComponentProps } from "react";
import Link from "next/link";

// Only the intended contact is fully prefetched, never every visible contact.
export function ContactIntentLink({ onMouseEnter, onFocus, onTouchStart, ...props }: Omit<ComponentProps<typeof Link>, "prefetch">) {
  const [prefetch, setPrefetch] = useState(false);
  return <Link {...props} prefetch={prefetch}
    onMouseEnter={event => { setPrefetch(true); onMouseEnter?.(event); }}
    onFocus={event => { setPrefetch(true); onFocus?.(event); }}
    onTouchStart={event => { setPrefetch(true); onTouchStart?.(event); }}
  />;
}
