"use client";

import { PublicText } from '@/components/public/public-locale';
import { PublicLink as Link } from '@/components/public/public-locale';
import { Button } from "@/components/ui/button";

export default function PublicError({ retry }: { retry: () => void }) {
  return <main id="main-content" className="p-subpage p-container">
    <h1><PublicText text={"This page is temporarily unavailable"}/></h1>
    <p role="alert"><PublicText text={"We couldn’t load the information for this page. Please try again."}/></p>
    <div className="p-button-group">
      <Button onClick={() => retry()}><PublicText text={"Try again"}/></Button>
      <Link href="/"><PublicText text={"Return to homepage"}/></Link>
    </div>
  </main>;
}
