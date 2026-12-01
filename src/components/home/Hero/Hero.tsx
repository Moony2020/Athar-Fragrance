import Image from "next/image";
import Link from "next/link";
import { FallbackImage } from "@/components/ui/FragranceFallback/FallbackImage";
import styles from "./Hero.module.css";

const shapes = {
  message: "M .024,.09 C .014,.04 .045,.018 .14,.018 C .36,.015 .64,.015 .86,.018 C .955,.018 .986,.04 .976,.09 C .966,.14 .953,.28 .975,.50 C .996,.72 .993,.84 .982,.91 C .971,.96 .955,.982 .86,.982 C .64,.985 .36,.985 .14,.982 C .045,.982 .029,.96 .018,.91 C .007,.84 .004,.72 .025,.50 C .047,.28 .034,.14 .024,.09 Z",
  left: "M .02,.16 C .06,.025 .22,.015 .42,.02 C .64,.025 .78,.015 .88,.02 C .93,.025 .95,.045 .962,.09 C .978,.14 .998,.28 .965,.50 C .932,.72 .936,.84 .954,.91 C .964,.95 .935,.982 .86,.982 C .65,.975 .44,1 .22,.982 C .06,.985 .01,.94 .015,.78 C .01,.56 .005,.34 .02,.16 Z",
  right: "M .038,.09 C .05,.045 .07,.025 .12,.02 C .22,.015 .36,.025 .58,.02 C .78,.015 .94,.025 .98,.16 C .995,.34 .99,.56 .985,.78 C .99,.94 .94,.985 .78,.982 C .56,1 .35,.975 .14,.982 C .065,.982 .036,.95 .046,.91 C .064,.84 .068,.72 .035,.50 C .002,.28 .022,.14 .038,.09 Z",
  rightTablet: "M .046,.09 C .035,.055 .060,.025 .12,.02 C .22,.015 .36,.025 .58,.02 C .78,.015 .94,.025 .98,.16 C .995,.34 .99,.56 .985,.78 C .99,.94 .94,.985 .78,.982 C .56,1 .35,.975 .14,.982 C .065,.982 .047,.945 .038,.91 C .020,.84 .016,.72 .049,.50 C .082,.28 .062,.14 .046,.09 Z",
  collection: "M .03,.24 C .07,.04 .18,.01 .34,.02 C .52,.02 .62,.08 .80,.05 C .95,.03 .99,.14 .99,.38 C .98,.57 .96,.70 .98,.84 C .99,.97 .92,.99 .77,.98 C .58,.96 .42,1 .23,.98 C .06,.96 .01,.82 .01,.60 C .01,.44 .01,.34 .03,.24 Z",
};

type FragranceSpotlight = {
  brand: string;
  name: string;
  price: string;
  image: string;
  alt: string;
  side: "left" | "right";
};

const leftFragrance: FragranceSpotlight = {
  brand: "Emporio Armani",
  name: "Stronger With You Intensely",
  price: "From 790 kr",
  image: "/images/hero/Intenselybotanical-v3.webp",
  alt: "Emporio Armani Stronger With You Intensely perfume bottle",
  side: "left",
};

const rightFragrance: FragranceSpotlight = {
  brand: "Dior",
  name: "Sauvage",
  price: "From 890 kr",
  image: "/images/hero/Dior-Sauvage-collection-v3.webp",
  alt: "Dior Sauvage perfume bottle",
  side: "right",
};

function ShapeBorder({ path, className }: { path: string; className?: string }) {
  return <svg className={`${styles.shapeBorder}${className ? ` ${className}` : ""}`} viewBox="0 0 1 1" preserveAspectRatio="none" aria-hidden="true"><path d={path} vectorEffect="non-scaling-stroke" /></svg>;
}

function FragranceSpotlightCard({ fragrance }: { fragrance: FragranceSpotlight }) {
  const sideClass = fragrance.side === "left" ? styles.fragranceLeft : styles.fragranceRight;
  return (
    <Link className={`${styles.glass} ${styles.fragranceCard} ${sideClass}`} href="/shop" aria-label={`Explore ${fragrance.brand} ${fragrance.name}, ${fragrance.price}`}>
      <span className={styles.fragranceImage}>
        <FallbackImage src={fragrance.image} alt={fragrance.alt} fill sizes="(max-width: 600px) 92vw, (max-width: 1050px) 46vw, 30vw" />
      </span>
      <span className={styles.fragranceName}>
        <span>{fragrance.brand}</span>
        <strong>{fragrance.name}</strong>
      </span>
      <span className={styles.priceAction}>
        <span>{fragrance.price}</span>
        <span aria-hidden="true">→</span>
      </span>
      {fragrance.side === "right" ? (
        <>
          <ShapeBorder path={shapes.right} className={styles.borderDesktop} />
          <ShapeBorder path={shapes.rightTablet} className={styles.borderTablet} />
        </>
      ) : (
        <ShapeBorder path={shapes.left} />
      )}
    </Link>
  );
}

export function Hero() {
  return (
    <section className={styles.hero} aria-labelledby="hero-title">
      <svg className={styles.definitions} aria-hidden="true"><defs>{Object.entries(shapes).map(([name, path]) => <clipPath id={`hero-shape-${name}`} clipPathUnits="objectBoundingBox" key={name}><path d={path} /></clipPath>)}</defs></svg>
      <div className={styles.inner}>
        <div className={styles.stage}>
          <h1 id="hero-title" className={styles.title}>Fragrance</h1>
          <div className={styles.heroImage} aria-hidden="true">
            <Image src="/images/hero/athar-bottle-v3.webp?v=20261130" alt="" fill priority unoptimized sizes="(max-width: 700px) 70vw, 32vw" />
          </div>
          <Link className={styles.shopLink} href="/shop">Shop now <span aria-hidden="true">⟶</span></Link>
          <div className={styles.sizes} aria-label="Fragrance sizes">
            <span>30 ml</span><span>50 ml</span><span className={styles.featuredSize}>100 ml</span>
          </div>
        </div>

        <div className={styles.mosaic}>
          <FragranceSpotlightCard fragrance={leftFragrance} />
          <div className={styles.messageSlot}>
            <div className={`${styles.glass} ${styles.message}`}>
              <p className={styles.messageHeading}>A scent journey,<br />made personal</p>
              <span className={styles.rule} />
              <p>Distinctive fragrances for the moments and stories that are uniquely yours.</p>
              <ShapeBorder path={shapes.message} />
            </div>
          </div>
          <FragranceSpotlightCard fragrance={rightFragrance} />
        </div>
      </div>
    </section>
  );
}
