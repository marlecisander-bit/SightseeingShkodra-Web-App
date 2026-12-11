'use client';

import { PublicLanguageSelector, PublicText, replacePublicLanguage, usePublicCopy } from "./public-locale";
import { localizedPath, splitPublicPath, publicPath } from "@/modules/content/public-locales/routing";
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useId, useRef, type ReactNode } from 'react';
import { BrandLogo } from './brand-logo';

export function BookingDialogFrame({ children, title }: { children: ReactNode; title: string }) {
  const publicT = usePublicCopy();
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const titleId = useId();

  const goBack = useCallback(() => {
    const { locale } = splitPublicPath(window.location.pathname);
    window.addEventListener('popstate', () => {
      const { path } = splitPublicPath(window.location.pathname);
      if (publicPath(path) && path !== '/book') {
        replacePublicLanguage(window.location.pathname + window.location.search + window.location.hash, locale);
      }
    }, { once: true });
    router.back();
  }, [router]);

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (!element.open) element.showModal();
    closeButton.current?.focus({ preventScroll: true });
    const viewport = window.visualViewport;
    const fitViewport = () => {
      if (viewport?.scale !== 1) return;
      element.style.setProperty('--checkout-viewport', `${viewport.height}px`);
      element.style.setProperty('--checkout-viewport-top', `${viewport.offsetTop}px`);
    };
    fitViewport();
    viewport?.addEventListener('resize', fitViewport);
    viewport?.addEventListener('scroll', fitViewport);
    const leave = (event: Event) => {
      const href = (event as CustomEvent<string | null>).detail;
      if (href) router.replace(localizedPath(href, splitPublicPath(window.location.pathname).locale), { scroll: false });
      else goBack();
    };
    element.addEventListener('booking:released', leave);

    return () => {
      viewport?.removeEventListener('resize', fitViewport);
      viewport?.removeEventListener('scroll', fitViewport);
      element.removeEventListener('booking:released', leave);
      if (element.open) element.close();
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    };
  }, [goBack, router]);

  return (
    <dialog ref={dialog} className="p-checkout-overlay" aria-labelledby={titleId}
      onCancel={event => { event.preventDefault(); closeButton.current?.click(); }}>
      <div className="p-checkout-overlay-bar">
        <BrandLogo light />
        <span id={titleId}><PublicText text={title}/></span><PublicLanguageSelector/>
        <button ref={closeButton} type="button" aria-label={publicT("Close booking")} data-checkout-close
          onClick={event => { if (!event.defaultPrevented) goBack(); }}>
          <span className="p-checkout-close-label"><PublicText text={"Close"}/></span> <span aria-hidden="true">×</span>
        </button>
      </div>
      {children}
    </dialog>
  );
}
