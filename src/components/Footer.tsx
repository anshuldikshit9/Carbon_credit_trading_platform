import Link from "next/link";

export default function Footer() {
  return (
    <footer className="relative mt-24 border-t border-zinc-200 bg-rose-50/80 dark:border-zinc-800 dark:bg-zinc-950/70">
      <div className="relative mx-auto max-w-7xl px-4 py-8">
        {/* Main Footer Content */}
        <div className="flex flex-col items-center gap-6">
          {/* Top Section: Copyright & Links */}
          <div className="flex flex-col md:flex-row items-center justify-between gap-4 w-full">
            {/* Copyright */}
            <p className="text-sm text-zinc-600 dark:text-zinc-400 text-center md:text-left">
              © {new Date().getFullYear()} VerdiLedger. All rights reserved.
            </p>

            {/* Navigation Links */}
            <div className="flex items-center gap-6 text-sm">
              <Link 
                href="/privacy" 
                className="text-zinc-700 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors duration-200"
              >
                Privacy
              </Link>
              <Link 
                href="/terms" 
                className="text-zinc-700 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors duration-200"
              >
                Terms
              </Link>
              <Link 
                href="/contact" 
                className="text-zinc-700 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors duration-200"
              >
                Contact
              </Link>
            </div>
          </div>
        </div>
      </div>
    </footer>
  );
}
