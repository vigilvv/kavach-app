import { motion, useReducedMotion } from "motion/react";
import { useI18n } from "../i18n";

const STEPS = ["1", "2", "3"] as const;

export function HowItWorks() {
  const { t } = useI18n();
  const reduce = useReducedMotion();
  return (
    <section id="how" aria-labelledby="how-title" className="mx-auto max-w-6xl px-4 sm:px-6">
      <h2 id="how-title" className="text-2xl font-semibold tracking-tight sm:text-3xl">{t("how.title")}</h2>
      <ol className="mt-6 grid gap-4 md:grid-cols-3">
        {STEPS.map((n, i) => (
          <motion.li
            key={n}
            initial={reduce ? false : { opacity: 0, y: 24 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: "-60px" }}
            transition={{ duration: 0.5, delay: i * 0.08 }}
            className="glass rounded-2xl p-6"
          >
            <span className="grid size-9 place-items-center rounded-full bg-white/10 text-sm font-semibold">{n}</span>
            <h3 className="mt-4 text-lg font-semibold">{t(`how.${n}.title`)}</h3>
            <p className="mt-2 text-sm leading-relaxed text-slate-300">{t(`how.${n}.body`)}</p>
          </motion.li>
        ))}
      </ol>
    </section>
  );
}
