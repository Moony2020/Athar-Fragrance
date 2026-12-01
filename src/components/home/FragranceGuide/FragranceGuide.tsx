import Image from "next/image";
import Link from "next/link";

import { Container } from "@/components/ui/Container/Container";
import { Section } from "@/components/ui/Section/Section";
import { TextLink } from "@/components/ui/TextLink/TextLink";

import styles from "./FragranceGuide.module.css";

type FragranceGuideItem = {
  id: "floral" | "woody" | "fresh" | "oriental";
  title: "Floral" | "Woody" | "Fresh" | "Oriental";
  description: string;
  notes: string;
  image: string;
  alt: string;
  href: string;
};

const fragranceFamilies: readonly FragranceGuideItem[] = [
  {
    id: "floral",
    title: "Floral",
    description: "Romantic · Ethereal",
    notes: "Rose · Neroli · Jasmine",
    image: "/images/home/guide-floral.webp",
    alt: "Dew-kissed pink rose petals and white jasmine blossoms on sunlit champagne linen",
    href: "/shop?family=amber-floral",
  },
  {
    id: "woody",
    title: "Woody",
    description: "Warm · Grounded",
    notes: "Oud · Amber · Cedar",
    image: "/images/home/guide-woody.webp",
    alt: "Raw aromatic oud wood and translucent amber resin with green leaves in warm sunlight",
    href: "/shop?family=woody",
  },
  {
    id: "fresh",
    title: "Fresh",
    description: "Invigorating · Clean",
    notes: "Lime · Mint · Bergamot",
    image: "/images/home/guide-fresh.webp",
    alt: "Chilled lime halves, crushed ice, mint leaves, and water droplets on warm stone",
    href: "/shop?family=fresh",
  },
  {
    id: "oriental",
    title: "Oriental",
    description: "Opulent · Seductive",
    notes: "Vanilla · Orchid · Musk",
    image: "/images/home/guide-oriental.webp",
    alt: "Dewy cream vanilla orchid flower resting in warm golden sunlight",
    href: "/shop?family=amber-woody",
  },
];

export function FragranceGuide() {
  return (
    <Section className={styles.section} id="guide" aria-labelledby="guide-title">
      <svg
        aria-hidden="true"
        className={styles.silkBackdrop}
        preserveAspectRatio="none"
        viewBox="0 0 1440 520"
      >
        <defs>
          <linearGradient id="guide-silk-ribbon" x1="0%" x2="100%" y1="0%" y2="0%">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0" />
            <stop offset="24%" stopColor="#fffdf9" stopOpacity="0.65" />
            <stop offset="68%" stopColor="#f3e1ca" stopOpacity="0.48" />
            <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path
          d="M 0 120 C 320 45, 680 185, 1020 95 C 1220 45, 1360 75, 1440 110"
          fill="none"
          stroke="url(#guide-silk-ribbon)"
          strokeWidth="2.5"
        />
        <path
          d="M 0 435 C 290 485, 610 385, 960 445 C 1180 482, 1340 455, 1440 420"
          fill="none"
          stroke="url(#guide-silk-ribbon)"
          strokeWidth="2"
        />
      </svg>

      <Container className={styles.container}>
        <div className={styles.grid}>
          <div className={styles.intro}>
            <div>
              <p className={styles.eyebrow}>Fragrance Guide</p>
              <h2 className={styles.title} id="guide-title">
                Discover Your Signature Scent
              </h2>
              <p className={styles.description}>
                Explore fragrance families and find the scent that reflects your personality, mood, and every occasion.
              </p>
            </div>
            <TextLink className={styles.cta} href="/shop">
              Explore the Guide <span aria-hidden="true">→</span>
            </TextLink>
          </div>

          {fragranceFamilies.map((family) => (
            <Link
              aria-label={`Explore ${family.title} fragrance family`}
              className={styles.card}
              href={family.href}
              key={family.id}
            >
              <span className={styles.mediaWrap}>
                <Image
                  alt={family.alt}
                  className={styles.image}
                  fill
                  sizes="(max-width: 600px) 46vw, (max-width: 1088px) 22vw, 18vw"
                  src={family.image}
                />
              </span>
              <span className={styles.overlay}>
                <span className={styles.overlayText}>
                  <span className={styles.cardTitle}>{family.title}</span>
                  <span className={styles.cardDescription}>{family.description}</span>
                </span>
                <span className={styles.bottomRow}>
                  <span className={styles.cardNotes}>{family.notes}</span>
                  <span className={styles.arrow} aria-hidden="true">
                    →
                  </span>
                </span>
              </span>
            </Link>
          ))}
        </div>
      </Container>
    </Section>
  );
}
