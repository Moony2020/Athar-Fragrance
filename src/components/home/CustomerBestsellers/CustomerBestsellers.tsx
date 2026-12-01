import { Container } from "@/components/ui/Container/Container";
import { Section } from "@/components/ui/Section/Section";
import { CustomerBestsellersCarousel } from "./CustomerBestsellersCarousel";
import styles from "./CustomerBestsellers.module.css";

export type BestsellerSignature = {
  id: string;
  tag: string;
  house: string;
  name: string;
  notes: string;
  size: string;
  price: string;
  rating: number;
  image: string;
  alt: string;
};

const bestsellerSignatures: readonly BestsellerSignature[] = [
  {
    id: "athar-no-01-bergamot",
    tag: "#1 Most Loved",
    house: "ATHAR Signature",
    name: "No. 01 Bergamot",
    notes: "Bergamot · Orange Blossom · Cedar",
    size: "50 ml",
    price: "1 299 kr",
    rating: 4.9,
    image: "/images/catalog/athar-test-no-01-v1.webp",
    alt: "ATHAR No. 01 Bergamot glass bottle on sunlit travertine stone with fresh bergamot",
  },
  {
    id: "athar-cedar-study",
    tag: "Woody Icon",
    house: "ATHAR Atelier",
    name: "Cedar Study",
    notes: "Juniper · Warm Cedar · Vetiver",
    size: "75 ml",
    price: "1 499 kr",
    rating: 4.9,
    image: "/images/catalog/cedar-study-v1.webp",
    alt: "ATHAR Cedar Study amber bottle on travertine pedestal with raw wood and white blossom",
  },
  {
    id: "athar-luminous-fig",
    tag: "Fresh Botanical",
    house: "ATHAR Atelier",
    name: "Luminous Fig",
    notes: "Fig Leaf · Black Tea · Sandalwood",
    size: "75 ml",
    price: "1 799 kr",
    rating: 4.8,
    image: "/images/catalog/luminous-fig-v1.webp",
    alt: "ATHAR Luminous Fig olive glass bottle beside ripe figs on travertine stone",
  },
  {
    id: "athar-velvet-sillage",
    tag: "Evening Classic",
    house: "ATHAR Privé",
    name: "Velvet Sillage",
    notes: "Blackcurrant · Rose · Smoked Amber",
    size: "50 ml",
    price: "1 699 kr",
    rating: 4.9,
    image: "/images/catalog/velvet-sillage-v1.webp",
    alt: "ATHAR Velvet Sillage crimson bottle on carved stone beside deep velvet drapery",
  },
  {
    id: "athar-smoked-obsidian",
    tag: "Limited Reserve",
    house: "ATHAR Privé",
    name: "Smoked Obsidian",
    notes: "Crisp Citrus · Smoked Tea · White Musk",
    size: "50 ml",
    price: "999 kr",
    rating: 4.8,
    image: "/images/catalog/no-media-study-v1.webp",
    alt: "ATHAR Smoked Obsidian dark glass flacon on dark volcanic basalt stone",
  },
];

export function CustomerBestsellers() {
  return (
    <Section
      className={styles.section}
      id="our-favorites"
      aria-labelledby="our-favorites-title"
    >
      <Container>
        <CustomerBestsellersCarousel items={bestsellerSignatures} />
      </Container>
    </Section>
  );
}
