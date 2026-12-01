import { Container } from "@/components/ui/Container/Container";
import { Section } from "@/components/ui/Section/Section";
import { SectionHeading } from "@/components/ui/SectionHeading/SectionHeading";
import { BestsellersCarousel } from "./BestsellersCarousel";
import styles from "./Bestsellers.module.css";

export type FeaturedFragrance = {
  id: string;
  brand: string;
  name: string;
  concentration: string;
  size: string;
  price: string;
  rating: number;
  reviewCount: number;
  image: string;
};

// Editorial display selection, not ATHAR offers or verified sales rankings.
// Replace these remote reference images with ATHAR-owned or licensed local assets
// before production.
const featuredFragrances: readonly FeaturedFragrance[] = [
  {
    id: "dior-sauvage",
    brand: "Dior",
    name: "Sauvage",
    concentration: "Eau de Toilette",
    size: "100 ml",
    price: "890 kr",
    rating: 4.9,
    reviewCount: 418,
    image: "https://images.matas.dk/trs/s365//encode/672698_1_20260313081500.jpg",
  },
  {
    id: "versace-eros",
    brand: "Versace",
    name: "Eros",
    concentration: "Eau de Toilette",
    size: "100 ml",
    price: "840 kr",
    rating: 4.8,
    reviewCount: 294,
    image: "https://static.thcdn.com/productimg/original/14271424-2605322025079028.jpg",
  },
  {
    id: "ysl-libre",
    brand: "Yves Saint Laurent",
    name: "Libre",
    concentration: "Eau de Parfum",
    size: "90 ml",
    price: "1 120 kr",
    rating: 4.9,
    reviewCount: 365,
    image: "https://cdn.grupoelcorteingles.es/SGFM/dctm/MEDIA03/202401/18/00116960342711____20__1200x1200.jpg",
  },
  {
    id: "lancome-la-vie-est-belle",
    brand: "Lancôme",
    name: "La Vie Est Belle",
    concentration: "Eau de Parfum",
    size: "100 ml",
    price: "980 kr",
    rating: 4.8,
    reviewCount: 312,
    image: "https://labelleperfumes.com/cdn/shop/products/la-vie-est-belle1_large.webp?v=1762198509",
  },
  {
    id: "armani-acqua-di-gio",
    brand: "Giorgio Armani",
    name: "Acqua di Giò",
    concentration: "Eau de Toilette",
    size: "100 ml",
    price: "890 kr",
    rating: 4.9,
    reviewCount: 276,
    image: "https://images.matas.dk/trs/s890//encode/3614273955553_20240312133524.jpg",
  },
];

export function Bestsellers() {
  return (
    <Section className={styles.section} id="bestsellers" aria-labelledby="bestsellers-title">
      <Container>
        <div className={styles.headingRow}>
          <SectionHeading
            className={styles.heading}
            description="A considered selection of renowned fragrance signatures."
            id="bestsellers-title"
            title="Fragrance Icons"
          />
        </div>
        <BestsellersCarousel fragrances={featuredFragrances} />
      </Container>
    </Section>
  );
}
