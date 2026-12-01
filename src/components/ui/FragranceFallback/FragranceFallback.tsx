import styles from "./FragranceFallback.module.css";

/** Branded ATHAR emblem shown behind perfume images while loading or when unavailable. */
export function FragranceFallback({ className }: { className?: string }) {
  return (
    <span aria-hidden="true" className={[styles.root, className].filter(Boolean).join(" ")}>
      <span className={styles.medallion}>
        <strong className={styles.wordmark}>ATHAR</strong>
        <span className={styles.rule} />
        <span className={styles.caption}>Haute Parfumerie</span>
      </span>
    </span>
  );
}
