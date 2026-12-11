"use client";

import { splitPublicPath } from "@/modules/content/public-locales/routing";
import {usePathname} from "next/navigation";
import type {ReactNode} from "react";

export function CheckoutChrome({children}:{children:ReactNode}) {
  const pathname = splitPublicPath(usePathname()).path;
  return pathname === "/book" || pathname.startsWith("/booking/") ? null : children;
}
