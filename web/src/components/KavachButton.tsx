import { motion, type MotionValue, useReducedMotion, useSpring, useTransform } from "motion/react";
import { useI18n } from "../i18n";
import { KavachIcon } from "./KavachIcon";

export type KavachButtonState = "idle" | "listening" | "processing";

const COLORS: Record<KavachButtonState, { rgb: string; text: string }> = {
  idle: { rgb: "255 59 92", text: "text-kavach-red" },
  listening: { rgb: "46 229 157", text: "text-kavach-green" },
  processing: { rgb: "139 123 255", text: "text-kavach-violet" },
};

const LABELS = { idle: "button.idle", listening: "button.listening", processing: "button.processing" } as const;

interface Props {
  state: KavachButtonState;
  /** Live mic level 0..1 (only used while listening). */
  level: MotionValue<number>;
  onPress: () => void;
  disabled?: boolean;
}

/**
 * The glowing shield button. Idle: red breathing glow. Listening: green, ring
 * follows mic level. Processing: rotating gradient ring.
 */
export function KavachButton({ state, level, onPress, disabled }: Props) {
  const { t } = useI18n();
  const reduce = useReducedMotion();
  const smooth = useSpring(level, { stiffness: 300, damping: 25, mass: 0.4 });
  const ringScale = useTransform(smooth, [0, 1], [1, reduce ? 1.06 : 1.35]);
  const ringOpacity = useTransform(smooth, [0, 1], [0.35, 0.95]);
  const { rgb, text } = COLORS[state];

  return (
    <div className="relative grid size-44 place-items-center sm:size-52" data-testid="kavach-button" data-state={state}>
      {/* Outer glow */}
      {state === "idle" && (
        <div
          className="kavach-breathe absolute inset-0 rounded-full"
          style={{ boxShadow: `0 0 60px 18px rgb(${rgb} / 0.45), 0 0 140px 40px rgb(${rgb} / 0.2)` }}
          aria-hidden
        />
      )}
      {state === "listening" && (
        <motion.div
          className="absolute inset-0 rounded-full"
          style={{
            scale: ringScale,
            opacity: ringOpacity,
            boxShadow: `0 0 50px 16px rgb(${rgb} / 0.55), 0 0 120px 36px rgb(${rgb} / 0.25)`,
            border: `2px solid rgb(${rgb} / 0.6)`,
          }}
          aria-hidden
        />
      )}
      {state === "processing" && (
        <>
          <div
            className="kavach-spin absolute -inset-1.5 rounded-full"
            style={{
              background: "conic-gradient(from 0deg, #8b7bff, #2ee59d, #ff3b5c, #ffb547, #8b7bff)",
              filter: "blur(1px)",
            }}
            aria-hidden
          />
          <div
            className="absolute inset-0 rounded-full"
            style={{ boxShadow: `0 0 70px 20px rgb(${rgb} / 0.35)` }}
            aria-hidden
          />
        </>
      )}

      <motion.button
        type="button"
        onClick={onPress}
        disabled={disabled || state === "processing"}
        aria-label={t(LABELS[state])}
        aria-pressed={state === "listening"}
        whileHover={reduce || state === "processing" ? undefined : { scale: 1.03 }}
        whileTap={reduce || state === "processing" ? undefined : { scale: 0.96 }}
        className={`relative grid size-full cursor-pointer place-items-center rounded-full border transition-colors duration-500 disabled:cursor-progress ${text}`}
        style={{
          // Solid base so the spinning ring behind only shows at the rim.
          background: `radial-gradient(circle at 50% 35%, rgb(${rgb} / 0.28), transparent 70%), #0a0e1c`,
          borderColor: `rgb(${rgb} / 0.55)`,
          boxShadow: `inset 0 0 40px rgb(${rgb} / 0.25), inset 0 1px 0 rgb(255 255 255 / 0.12)`,
        }}
      >
        <KavachIcon className="size-20 drop-shadow-[0_0_12px_currentColor] sm:size-24" />
      </motion.button>
    </div>
  );
}
