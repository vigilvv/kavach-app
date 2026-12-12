import { motion, type MotionValue, useReducedMotion, useSpring, useTransform } from "motion/react";
import type { CSSProperties } from "react";
import { useI18n } from "../i18n";
import { KavachIcon } from "./KavachIcon";

export type KavachButtonState = "idle" | "listening" | "processing" | "speaking";

const COLORS: Record<KavachButtonState, { rgb: string; text: string }> = {
  idle: { rgb: "255 59 92", text: "text-kavach-red" },
  listening: { rgb: "46 229 157", text: "text-kavach-green" },
  processing: { rgb: "139 123 255", text: "text-kavach-violet" },
  speaking: { rgb: "56 189 248", text: "text-sky-400" },
};

const LABELS = { idle: "button.idle", listening: "button.listening", processing: "button.processing", speaking: "button.speaking" } as const;

/** Relative height of each of the five bars (same shape as the shield's sound wave). */
const BAR_SHAPE = [0.35, 0.65, 1, 0.65, 0.35];

interface Props {
  state: KavachButtonState;
  /** Live mic level 0..1 (only used while listening). */
  level: MotionValue<number>;
  onPress: () => void;
  disabled?: boolean;
}

/** One bar of the live level meter: grows with the mic level. */
function LevelBar({ level, shape }: { level: MotionValue<number>; shape: number }) {
  const scaleY = useTransform(level, [0, 1], [0.18, shape]);
  return <motion.span className="h-full w-[5%] origin-center rounded-full bg-current" style={{ scaleY }} />;
}

/**
 * The glowing shield button. Idle: red breathing glow. Listening: green, the shield's
 * bars become a live level meter. Processing: rotating gradient ring. Speaking: blue,
 * bars move with the reply; tap to stop it.
 */
export function KavachButton({ state, level, onPress, disabled }: Props) {
  const { t } = useI18n();
  const reduce = useReducedMotion();
  const smooth = useSpring(level, { stiffness: 300, damping: 25, mass: 0.4 });
  const ringScale = useTransform(smooth, [0, 1], [1, reduce ? 1.06 : 1.35]);
  const ringOpacity = useTransform(smooth, [0, 1], [0.35, 0.95]);
  const { rgb, text } = COLORS[state];
  const showMeter = state === "listening" || state === "speaking";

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
      {state === "speaking" && (
        <div
          className="kavach-breathe absolute inset-0 rounded-full"
          style={{ boxShadow: `0 0 50px 14px rgb(${rgb} / 0.4), 0 0 110px 32px rgb(${rgb} / 0.18)`, border: `2px solid rgb(${rgb} / 0.45)` }}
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
        className={`relative grid size-full cursor-pointer place-items-center rounded-full border transition-colors duration-200 disabled:cursor-progress ${text}`}
        style={{
          // Solid base so the spinning ring behind only shows at the rim.
          background: `radial-gradient(circle at 50% 35%, rgb(${rgb} / 0.28), transparent 70%), #0a0e1c`,
          borderColor: `rgb(${rgb} / 0.55)`,
          boxShadow: `inset 0 0 40px rgb(${rgb} / 0.25), inset 0 1px 0 rgb(255 255 255 / 0.12)`,
        }}
      >
        <span className="relative grid size-20 place-items-center sm:size-24">
          <KavachIcon className="size-full drop-shadow-[0_0_12px_currentColor]" bars={!showMeter} />
          {showMeter && (
            // Sits where the shield's sound-wave bars are drawn (x 21..43, y 18..44 of 64).
            <span className="absolute inset-x-[30%] top-[28%] flex h-[41%] items-center justify-between" aria-hidden="true" data-testid="level-meter">
              {state === "listening"
                ? BAR_SHAPE.map((shape, i) => <LevelBar key={i} level={smooth} shape={shape} />)
                : BAR_SHAPE.map((shape, i) => (
                    <span
                      key={i}
                      className="kavach-talk h-full w-[5%] origin-center rounded-full bg-current"
                      style={{ "--bar": shape, animationDelay: `${i * 110}ms` } as CSSProperties}
                    />
                  ))}
            </span>
          )}
        </span>
      </motion.button>
    </div>
  );
}
