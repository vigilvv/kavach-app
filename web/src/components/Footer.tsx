export function Footer() {
  return (
    <footer className="mt-24 border-t border-white/10 bg-ink-950/60">
      <div className="mx-auto grid max-w-6xl gap-6 px-4 py-10 text-sm text-slate-400 sm:grid-cols-3 sm:px-6">
        <div>
          <p className="font-medium text-slate-200">Lost money to a scam?</p>
          <p className="mt-1">
            Call <a href="tel:1930" className="font-semibold text-white underline underline-offset-4">1930</a> immediately, the national cyber fraud helpline.
          </p>
        </div>
        <div>
          <p className="font-medium text-slate-200">Report it</p>
          <p className="mt-1">
            File a complaint at{" "}
            <a href="https://cybercrime.gov.in" target="_blank" rel="noreferrer" className="text-white underline underline-offset-4">
              cybercrime.gov.in
            </a>
          </p>
        </div>
        <div className="sm:text-right">
          <p>Kavach gives guidance, not legal advice. Your audio is never stored.</p>
          <p className="mt-1 text-slate-500">Built hands-free with Wispr Flow</p>
        </div>
      </div>
    </footer>
  );
}
