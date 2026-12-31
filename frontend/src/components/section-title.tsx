"use client";

import { motion } from "framer-motion";

export function SectionTitle({
  eyebrow,
  title,
  description,
  centered = false,
}: {
  eyebrow: string;
  title: string;
  description?: string;
  centered?: boolean;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 18 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-80px" }}
      transition={{ duration: 0.65 }}
      className={centered ? "mx-auto max-w-2xl text-center" : "max-w-2xl"}
    >
      <span className="eyebrow">{eyebrow}</span>
      <div className={`mt-5 flex items-center gap-4 ${centered ? "justify-center" : ""}`}>
        <span className="gold-rule" />
        <h2 className="display-title text-4xl leading-[1.05] text-ivory sm:text-5xl">{title}</h2>
      </div>
      {description && <p className={`mt-5 max-w-xl text-sm leading-7 text-neutral-400 ${centered ? "mx-auto" : ""}`}>{description}</p>}
    </motion.div>
  );
}