"use client";

import {usePathname} from "next/navigation";
import type {ReactNode} from "react";

export function CheckoutChrome({children}:{children:ReactNode}) {
  const pathname = usePathname();
  return pathname === "/book" || pathname.startsWith("/booking/") ? null : children;
}
