"use client";

import Link from "next/link";
import type {ComponentProps} from "react";
import type {BookableProduct} from "@/modules/booking/products";

type Props = Omit<ComponentProps<typeof Link>, "href"> & {product:BookableProduct};

export function ProductBookingLink({product,...props}: Props) {
  if(product.active===false)return <span className={props.className} aria-disabled="true">Booking unavailable</span>;
  return <Link scroll={false} {...props} href={`/book?productId=${encodeURIComponent(product.id)}`}/>;
}
