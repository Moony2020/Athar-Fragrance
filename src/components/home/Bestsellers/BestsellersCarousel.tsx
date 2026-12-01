"use client";

import Link from "next/link";
import { useCallback, useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { HeartIcon } from "@/components/icons/HeartIcon";
import { FallbackImage } from "@/components/ui/FragranceFallback/FallbackImage";
import type { FeaturedFragrance } from "./Bestsellers";
import styles from "./Bestsellers.module.css";

type BestsellersCarouselProps = {
  fragrances: readonly FeaturedFragrance[];
};

const FAVORITES_STORAGE_KEY = "athar-featured-favorites";
const FAVORITES_EVENT = "athar:featured-favorites-change";

function subscribeFavorites(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener(FAVORITES_EVENT, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(FAVORITES_EVENT, callback);
  };
}

function getFavoritesSnapshot() {
  try {
    return window.localStorage.getItem(FAVORITES_STORAGE_KEY) ?? "{}";
  } catch {
    return "{}";
  }
}

function getServerFavoritesSnapshot() {
  return "{}";
}

const cardShapes = {
  waveA:
    "M .036,.088 C .052,.036 .115,.016 .27,.020 C .49,.025 .69,.044 .865,.022 C .935,.013 .960,.040 .968,.092 C .988,.23 .992,.38 .966,.52 C .942,.66 .946,.80 .964,.910 C .972,.955 .938,.984 .84,.980 C .62,.970 .40,.990 .175,.980 C .068,.976 .030,.948 .024,.905 C .008,.77 .012,.62 .030,.48 C .048,.34 .020,.18 .036,.088 Z",
  waveB:
    "M .034,.092 C .042,.040 .068,.013 .145,.022 C .32,.044 .52,.025 .74,.020 C .895,.016 .952,.036 .966,.088 C .982,.18 .954,.34 .972,.48 C .990,.62 .992,.77 .976,.905 C .970,.948 .932,.976 .825,.980 C .60,.990 .38,.970 .16,.980 C .062,.984 .028,.955 .036,.910 C .014,.80 .010,.66 .034,.52 C .058,.38 .054,.23 .034,.092 Z",
} as const;

function BagIcon({ added }: { added: boolean }) {
  return (
    <svg aria-hidden="true" fill="none" viewBox="0 0 24 24">
      <path
        d="M5 9.2h14l-1.05 9.8H6.05L5 9.2Z"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="1.75"
      />
      <path
        d="M8.75 9.2V7a3.25 3.25 0 0 1 6.5 0v2.2"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="1.75"
      />
      {added ? (
        <path
          d="m9.2 14.1 1.9 1.9 3.8-4"
          stroke="currentColor"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="1.85"
        />
      ) : null}
    </svg>
  );
}

function RatingStars({ rating, reviewCount }: { rating: number; reviewCount: number }) {
  const starGradientId = useId();

  return (
    <div
      className={styles.ratingRow}
      aria-label={`Rated ${rating.toFixed(1)} out of 5 from ${reviewCount} reviews`}
    >
      <span className={styles.stars} aria-hidden="true">
        {[1, 2, 3, 4, 5].map((starIndex) => {
          const fillRatio = Math.max(0, Math.min(1, rating - (starIndex - 1)));
          const gradId = `${starGradientId}-${starIndex}`;

          return (
            <svg className={styles.starIcon} key={starIndex} viewBox="0 0 20 20">
              <defs>
                <linearGradient id={gradId} x1="0%" x2="100%" y1="0%" y2="0%">
                  <stop offset={`${Math.round(fillRatio * 100)}%`} stopColor="#c58f38" />
                  <stop offset={`${Math.round(fillRatio * 100)}%`} stopColor="#dfcfbc" />
                </linearGradient>
              </defs>
              <path
                d="M10 1.8l2.45 4.96 5.47.8-3.96 3.86.94 5.45L10 14.3l-4.9 2.57.94-5.45-3.96-3.86 5.47-.8L10 1.8Z"
                fill={`url(#${gradId})`}
              />
            </svg>
          );
        })}
      </span>
      <span className={styles.ratingValue}>{rating.toFixed(1)}</span>
      <span className={styles.ratingCount}>({reviewCount})</span>
    </div>
  );
}

export function BestsellersCarousel({ fragrances }: BestsellersCarouselProps) {
  const trackRef = useRef<HTMLUListElement>(null);
  const clipPrefix = useId();
  const [canScrollBack, setCanScrollBack] = useState(false);
  const [canScrollForward, setCanScrollForward] = useState(false);
  const favoritesRaw = useSyncExternalStore(
    subscribeFavorites,
    getFavoritesSnapshot,
    getServerFavoritesSnapshot,
  );
  const favorites = useMemo<Record<string, boolean>>(() => {
    try {
      const parsed = JSON.parse(favoritesRaw) as Record<string, boolean>;
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch {
      return {};
    }
  }, [favoritesRaw]);
  const [addedIds, setAddedIds] = useState<Record<string, boolean>>({});
  const addTimersRef = useRef<Record<string, ReturnType<typeof setTimeout>>>({});

  useEffect(() => {
    const timers = addTimersRef.current;
    return () => {
      Object.values(timers).forEach(clearTimeout);
    };
  }, []);

  const updateScrollState = useCallback(() => {
    const track = trackRef.current;
    if (!track) return;

    setCanScrollBack(track.scrollLeft > 1);
    setCanScrollForward(track.scrollLeft + track.clientWidth < track.scrollWidth - 1);
  }, []);

  useEffect(() => {
    const track = trackRef.current;
    if (!track) return;

    updateScrollState();
    const observer = new ResizeObserver(updateScrollState);
    observer.observe(track);
    track.addEventListener("scroll", updateScrollState, { passive: true });

    return () => {
      observer.disconnect();
      track.removeEventListener("scroll", updateScrollState);
    };
  }, [updateScrollState, fragrances.length]);

  function scroll(direction: -1 | 1) {
    const track = trackRef.current;
    if (!track) return;

    track.scrollBy({ left: direction * track.clientWidth * 0.82, behavior: "smooth" });
  }

  function toggleFavorite(id: string) {
    const next = { ...favorites, [id]: !favorites[id] };
    try {
      window.localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(next));
      window.dispatchEvent(new Event(FAVORITES_EVENT));
    } catch {
      // Ignore storage errors in restricted contexts.
    }
  }

  function handleAddToCart(id: string) {
    setAddedIds((prev) => ({ ...prev, [id]: true }));
    if (addTimersRef.current[id]) {
      clearTimeout(addTimersRef.current[id]);
    }
    addTimersRef.current[id] = setTimeout(() => {
      setAddedIds((prev) => ({ ...prev, [id]: false }));
    }, 2200);
  }

  const waveAId = `${clipPrefix}-wave-a`;
  const waveBId = `${clipPrefix}-wave-b`;

  return (
    <>
      <svg className={styles.definitions} aria-hidden="true">
        <defs>
          <clipPath id={waveAId} clipPathUnits="objectBoundingBox">
            <path d={cardShapes.waveA} />
          </clipPath>
          <clipPath id={waveBId} clipPathUnits="objectBoundingBox">
            <path d={cardShapes.waveB} />
          </clipPath>
        </defs>
      </svg>

      <div className={styles.carouselToolbar}>
        <Link className={styles.exploreAll} href="/shop">
          Explore fragrances <span aria-hidden="true">→</span>
        </Link>
      </div>

      <div className={styles.carouselStage}>
        {canScrollBack && (
          <button
            aria-label="Scroll fragrances left"
            className={`${styles.carouselButton} ${styles.carouselButtonLeft}`}
            onClick={() => scroll(-1)}
            type="button"
          >
            <span aria-hidden="true">←</span>
          </button>
        )}

        <ul className={styles.productGrid} aria-label="Selected fragrance references" ref={trackRef}>
          {fragrances.map((fragrance, index) => {
            const isWaveA = index % 2 === 0;
            const shapePath = isWaveA ? cardShapes.waveA : cardShapes.waveB;
            const clipId = isWaveA ? waveAId : waveBId;
            const isFavorite = Boolean(favorites[fragrance.id]);
            const isAdded = Boolean(addedIds[fragrance.id]);

            return (
              <li className={styles.productItem} key={fragrance.id}>
                <div className={styles.cardSlot}>
                  <article
                    className={styles.productCard}
                    style={{ clipPath: `url(#${clipId})` }}
                  >
                    <div className={styles.productVisual}>
                      <div className={styles.visualSpotlight} aria-hidden="true" />
                      <FallbackImage
                        alt={`${fragrance.brand} ${fragrance.name} ${fragrance.concentration}, ${fragrance.size}`}
                        className={styles.productImage}
                        fill
                        sizes="(max-width: 600px) 48vw, (max-width: 1000px) 32vw, 22vw"
                        src={fragrance.image}
                        unoptimized
                      />
                      <button
                        aria-label={`${isFavorite ? "Remove" : "Add"} ${fragrance.name} ${isFavorite ? "from" : "to"} favorites`}
                        aria-pressed={isFavorite}
                        className={styles.favoriteButton}
                        onClick={() => toggleFavorite(fragrance.id)}
                        type="button"
                      >
                        <HeartIcon filled={isFavorite} />
                      </button>
                    </div>

                    <div className={styles.productDetails}>
                      <div className={styles.detailsBody}>
                        <div className={styles.metaRow}>
                          <p className={styles.brand}>{fragrance.brand}</p>
                          <span className={styles.price}>{fragrance.price}</span>
                        </div>

                        <h3 className={styles.title}>{fragrance.name}</h3>
                        <p className={styles.concentration}>
                          {fragrance.concentration} · {fragrance.size}
                        </p>

                        <RatingStars
                          rating={fragrance.rating}
                          reviewCount={fragrance.reviewCount}
                        />
                      </div>

                      <button
                        aria-label={`Add ${fragrance.name} to cart`}
                        className={`${styles.addToCartButton} ${isAdded ? styles.addToCartAdded : ""}`}
                        onClick={() => handleAddToCart(fragrance.id)}
                        type="button"
                      >
                        <BagIcon added={isAdded} />
                        <span>{isAdded ? "Added to Cart" : "Add to Cart"}</span>
                      </button>
                    </div>

                    <svg
                      className={styles.shapeBorder}
                      viewBox="0 0 1 1"
                      preserveAspectRatio="none"
                      aria-hidden="true"
                    >
                      <path d={shapePath} vectorEffect="non-scaling-stroke" />
                    </svg>
                  </article>
                </div>
              </li>
            );
          })}
        </ul>

        {canScrollForward && (
          <button
            aria-label="Scroll fragrances right"
            className={`${styles.carouselButton} ${styles.carouselButtonRight}`}
            onClick={() => scroll(1)}
            type="button"
          >
            <span aria-hidden="true">→</span>
          </button>
        )}
      </div>
    </>
  );
}
