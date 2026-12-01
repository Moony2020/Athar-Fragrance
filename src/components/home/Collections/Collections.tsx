import Link from "next/link";
import { Container } from "@/components/ui/Container/Container";
import { FallbackImage } from "@/components/ui/FragranceFallback/FallbackImage";
import { Section } from "@/components/ui/Section/Section";
import { SectionHeading } from "@/components/ui/SectionHeading/SectionHeading";
import styles from "./Collections.module.css";

type CollectionCard = {
  description: readonly string[];
  href: string;
  shape: string;
  slug: "her" | "him" | "unisex" | "new";
  title: string;
  image: string;
};

type PromiseItem = {
  id: "authentic" | "delivery" | "returns" | "curated";
  title: string;
  detail: string;
};

const collections: readonly CollectionCard[] = [
  {
    description: ["Elegant.", "Feminine.", "Timeless."],
    href: "/shop/women",
    shape: "M .038,.18 C .06,.04 .16,.01 .34,.025 C .52,.035 .68,.062 .84,.030 C .91,.018 .946,.050 .960,.10 C .986,.18 .996,.34 .964,.52 C .934,.70 .942,.85 .962,.92 C .972,.96 .942,.988 .84,.982 C .62,.965 .42,.995 .20,.975 C .065,.962 .016,.915 .014,.78 C .006,.56 .016,.34 .038,.18 Z",
    slug: "her",
    title: "For Her",
    image: "/images/home/forher.webp",
  },
  {
    description: ["Bold.", "Refined.", "Distinctive."],
    href: "/shop/men",
    shape: "M .030,.10 C .016,.058 .06,.018 .18,.018 C .38,.015 .58,.068 .80,.028 C .91,.010 .956,.042 .966,.10 C .940,.19 .934,.34 .966,.51 C .996,.68 .988,.83 .964,.92 C .952,.962 .915,.988 .80,.982 C .58,.968 .36,.995 .15,.980 C .065,.976 .044,.955 .032,.92 C .012,.85 .004,.70 .034,.52 C .066,.34 .056,.18 .030,.10 Z",
    slug: "him",
    title: "For Him",
    image: "/images/home/forhim.webp",
  },
  {
    description: ["For Everyone."],
    href: "/shop/unisex",
    shape: "M .036,.10 C .050,.052 .09,.018 .22,.020 C .42,.028 .62,.068 .82,.030 C .915,.014 .948,.050 .960,.10 C .986,.18 .996,.34 .964,.52 C .934,.70 .942,.85 .962,.92 C .972,.96 .942,.988 .84,.982 C .62,.992 .40,.968 .16,.982 C .052,.986 .018,.955 .034,.92 C .058,.83 .066,.68 .036,.51 C .004,.34 .010,.19 .036,.10 Z",
    slug: "unisex",
    title: "Unisex",
    image: "/images/home/unisex.webp",
  },
  {
    description: ["Recently", "Added", "Selections."],
    href: "/shop",
    shape: "M .030,.10 C .016,.058 .06,.018 .18,.018 C .40,.015 .60,.058 .82,.025 C .925,.010 .966,.055 .974,.18 C .990,.38 .994,.60 .982,.78 C .978,.915 .930,.964 .79,.976 C .58,.994 .36,.972 .15,.982 C .065,.985 .044,.955 .032,.92 C .012,.85 .004,.70 .034,.52 C .066,.34 .056,.18 .030,.10 Z",
    slug: "new",
    title: "New\nArrivals",
    image: "/images/home/newarrivals.webp",
  },
];

const promises: readonly PromiseItem[] = [
  { id: "authentic", title: "Authentic Fragrances", detail: "100% Original & Verified" },
  { id: "delivery", title: "Secure Delivery", detail: "Fast & Reliable Shipping" },
  { id: "returns", title: "Easy Returns", detail: "Hassle-Free & Simple" },
  { id: "curated", title: "Carefully Curated", detail: "By Fragrance Experts" },
];

function PromiseIcon({ id }: { id: PromiseItem["id"] }) {
  if (id === "authentic") {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M12 3.5 5.5 6.2v5.4c0 4.3 2.8 7.8 6.5 9 3.7-1.2 6.5-4.7 6.5-9V6.2L12 3.5Z" />
        <path d="m9.2 12.1 1.9 1.9 3.7-3.9" />
      </svg>
    );
  }
  if (id === "delivery") {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M3.5 7.5h11v9h-11z" />
        <path d="M14.5 10h3.6l2.4 2.8v3.7h-6" />
        <circle cx="7.5" cy="17.5" r="1.7" />
        <circle cx="17.5" cy="17.5" r="1.7" />
      </svg>
    );
  }
  if (id === "returns") {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M4.5 11.5a7.5 7.5 0 0 1 13-5.1L19.5 8.5" />
        <path d="M19.5 4.5v4h-4" />
        <path d="M19.5 12.5a7.5 7.5 0 0 1-13 5.1L4.5 15.5" />
        <path d="M4.5 19.5v-4h4" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M6.5 5h11l3 4.5L12 19.5 3.5 9.5 6.5 5Z" />
      <path d="M3.5 9.5h17M9 5l3 14.5L15 5" />
    </svg>
  );
}

export function Collections() {
  return (
    <Section className={styles.section} id="collections" aria-labelledby="collections-title">
      <svg className={styles.definitions} aria-hidden="true">
        <defs>
          {collections.map((c) => (
            <clipPath id={`collections-clip-${c.slug}`} clipPathUnits="objectBoundingBox" key={c.slug}>
              <path d={c.shape} />
            </clipPath>
          ))}
        </defs>
      </svg>

      <Container className={styles.container}>
        <div className={styles.headingRow}>
          <SectionHeading
            className={styles.heading}
            description="Find the fragrance that fits your story."
            id="collections-title"
            title="Shop by Collection"
          />
          <Link className={styles.exploreAll} href="/shop">Explore all <span aria-hidden="true">→</span></Link>
        </div>

        <div className={styles.grid}>
          {collections.map((collection) => (
            <div className={`${styles.cardSlot} ${styles[`slot_${collection.slug}`]}`} key={collection.slug}>
              <Link
                aria-label={`Browse ${collection.title.replace("\n", " ")} collection`}
                className={`${styles.card} ${styles[collection.slug]}`}
                href={collection.href}
              >
                <FallbackImage alt="" className={styles.cardImage} src={collection.image} />
                <span className={styles.scrim} aria-hidden="true" />
                <span className={styles.cardBody}>
                  <span className={styles.cardText}>
                    <span className={styles.cardTitle}>{collection.title}</span>
                    <span className={styles.cardDescription}>
                      {collection.description.map((line) => <span key={line}>{line}</span>)}
                    </span>
                  </span>
                  <span className={styles.arrow} aria-hidden="true">→</span>
                </span>
                <svg className={styles.shapeBorder} viewBox="0 0 1 1" preserveAspectRatio="none" aria-hidden="true">
                  <path d={collection.shape} vectorEffect="non-scaling-stroke" />
                </svg>
              </Link>
            </div>
          ))}
        </div>

        <ul className={styles.promises} aria-label="Store guarantees">
          {promises.map((item) => (
            <li className={styles.promiseItem} key={item.id}>
              <PromiseIcon id={item.id} />
              <span className={styles.promiseText}>
                <strong>{item.title}</strong>
                <span>{item.detail}</span>
              </span>
            </li>
          ))}
        </ul>
      </Container>
    </Section>
  );
}
