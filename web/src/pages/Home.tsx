import { motion } from "motion/react";

/** Placeholder hero; the real Kavach button arrives in step 2. */
export function Home() {
  return (
    <section className="mx-auto flex max-w-3xl flex-col items-center px-4 py-24 text-center">
      <motion.div
        initial={{ opacity: 0, scale: 0.9 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.5 }}
        className="mb-8 h-40 w-40 rounded-full bg-kavach-red/80 shadow-[0_0_60px_10px_rgba(255,59,92,0.45)]"
        aria-hidden
      />
      <h1 className="text-4xl font-semibold tracking-tight sm:text-5xl">Is it a scam? Just ask.</h1>
      <p className="mt-4 text-slate-300">Describe the call or message in your language.</p>
    </section>
  );
}
