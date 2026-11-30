import React, { useEffect, useState } from 'react';
import { Check, Copy, Download, Laptop, Smartphone, X } from 'lucide-react';
import type { LanguageMode } from '../types/cricket';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

interface PWAInstallButtonProps {
  language?: LanguageMode;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  language = 'en',
}) => {
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [showGuide, setShowGuide] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);

  useEffect(() => {
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone ===
        true;
    setIsInstalled(isStandalone);

    const handlePrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const handleInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
      setShowGuide(false);
    };

    window.addEventListener('beforeinstallprompt', handlePrompt);
    window.addEventListener('appinstalled', handleInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', handlePrompt);
      window.removeEventListener('appinstalled', handleInstalled);
    };
  }, []);

  if (isInstalled) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-medium text-emerald-800 whitespace-nowrap shrink-0">
        <Check className="h-3.5 w-3.5" aria-hidden="true" />
        <span>{language === 'ur' ? 'انسٹال شدہ' : 'Installed'}</span>
      </span>
    );
  }

  const handleInstallClick = async () => {
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      if (outcome === 'accepted') {
        setIsInstalled(true);
        setDeferredPrompt(null);
        return;
      }
    }
    setShowGuide(true);
  };

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(window.location.origin);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      // Fallback ignored if clipboard blocked
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={handleInstallClick}
        className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-700 bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-800 whitespace-nowrap shrink-0"
      >
        <Download className="h-3.5 w-3.5" aria-hidden="true" />
        <span>
          {language === 'ur' ? 'موبائل / لیپ ٹاپ انسٹال' : 'Install App'}
        </span>
      </button>

      {showGuide && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-install-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3
                  id="pwa-install-title"
                  className="font-display text-lg font-bold text-slate-950"
                  dir="auto"
                >
                  {language === 'ur'
                    ? 'موبائل اور لیپ ٹاپ پر انسٹال کریں'
                    : 'Install CricAgent on Mobile & Laptop'}
                </h3>
                <p className="mt-1 text-xs text-slate-600" dir="auto">
                  {language === 'ur'
                    ? 'آف لائن سپورٹ اور فل اسکرین ایپ کی طرح چلانے کے لیے اپنے ڈیوائس پر انسٹال کریں۔'
                    : 'Install as a standalone app with offline caching on Android, iOS, Windows, or macOS.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Close install instructions"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-3 text-xs text-slate-700" dir="auto">
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-1">
                <div className="flex items-center gap-1.5 font-semibold text-slate-900">
                  <Smartphone className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                  <span>
                    {language === 'ur'
                      ? 'اینڈرائیڈ (Chrome) / آئی فون (Safari)'
                      : 'Android (Chrome) & iPhone / iPad (Safari)'}
                  </span>
                </div>
                <p className="leading-relaxed text-slate-600">
                  {language === 'ur'
                    ? '• اینڈرائیڈ: Chrome مینیو (⋮) کھولیں اور "Install app" یا "Add to Home screen" دبائیں۔'
                    : '• Android: Open Chrome menu (⋮) and tap "Install app" or "Add to Home screen".'}
                </p>
                <p className="leading-relaxed text-slate-600">
                  {language === 'ur'
                    ? '• آئی فون/آئی پیڈ: Safari میں Share بٹن دبائیں اور "Add to Home Screen" منتخب کریں۔'
                    : '• iOS Safari: Tap the Share icon and choose "Add to Home Screen".'}
                </p>
              </div>

              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-1">
                <div className="flex items-center gap-1.5 font-semibold text-slate-900">
                  <Laptop className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                  <span>
                    {language === 'ur'
                      ? 'لیپ ٹاپ / ڈیسک ٹاپ (Chrome / Edge)'
                      : 'Laptop & Desktop (Chrome / Edge)'}
                  </span>
                </div>
                <p className="leading-relaxed text-slate-600">
                  {language === 'ur'
                    ? 'ایڈریس بار کے دائیں جانب انسٹال آئیکن (⊕) پر کلک کریں یا براؤزر مینیو سے "Install CricAgent Studio" منتخب کریں۔'
                    : 'Click the Install icon (⊕) in your browser address bar, or open browser menu → Save and Share → Install CricAgent Studio.'}
                </p>
              </div>
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-4">
              <button
                type="button"
                onClick={handleCopyUrl}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
              >
                {copiedUrl ? (
                  <Check className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                ) : (
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>
                  {copiedUrl
                    ? language === 'ur'
                      ? 'لنک کاپی ہو گیا'
                      : 'App Link Copied'
                    : language === 'ur'
                      ? 'ایپ لنک کاپی کریں'
                      : 'Copy App Link'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="min-h-[40px] rounded-lg bg-slate-900 px-4 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
              >
                {language === 'ur' ? 'بند کریں' : 'Close'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
