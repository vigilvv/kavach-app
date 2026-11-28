import { motion, useReducedMotion } from "motion/react";

const STEPS = [
  { n: "1", title: "Tap and speak", body: "Describe the call, SMS or WhatsApp message in your own language. Mixing languages is fine." },
  { n: "2", title: "Kavach checks it", body: "Known scam rules and AI cross-check each other. Unclear cases get a deeper check against current scam reports." },
  { n: "3", title: "Hear the verdict", body: "A calm spoken answer in your language, the red flags, and exactly what to do next, including 1930." },
];

export function HowItWorks() {
  const reduce = useReducedMotion();
  return (
    <section id="how" aria-labelledby="how-title" className="mx-auto max-w-6xl px-4 sm:px-6">
      <h2 id="how-title" className="text-2xl font-semibold tracking-tight sm:text-3xl">How Kavach works</h2>
      <ol className="mt-6 grid gap-4 md:grid-cols-3">
        {STEPS.map((s, i) => (
          <motion.li
            key={s.n}
            initial={reduce ? false : { opacity: 0, y: 24 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: "-60px" }}
            transition={{ duration: 0.5, delay: i * 0.08 }}
            className="glass rounded-2xl p-6"
          >
            <span className="grid size-9 place-items-center rounded-full bg-white/10 text-sm font-semibold">{s.n}</span>
            <h3 className="mt-4 text-lg font-semibold">{s.title}</h3>
            <p className="mt-2 text-sm leading-relaxed text-slate-300">{s.body}</p>
          </motion.li>
        ))}
      </ol>
    </section>
  );
}
