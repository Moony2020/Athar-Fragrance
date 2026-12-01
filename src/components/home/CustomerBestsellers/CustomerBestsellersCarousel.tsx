"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { HeartIcon } from "@/components/icons/HeartIcon";
import { FallbackImage } from "@/components/ui/FragranceFallback/FallbackImage";
import type { BestsellerSignature } from "./CustomerBestsellers";
import styles from "./CustomerBestsellers.module.css";

type CustomerBestsellersCarouselProps = {
  items: readonly BestsellerSignature[];
};

const STORAGE_KEY = "athar-bestseller-favorites";
const STORAGE_EVENT = "athar:bestseller-favorites-change";

function subscribeFavorites(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener(STORAGE_EVENT, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(STORAGE_EVENT, callback);
  };
}

function getFavoritesSnapshot() {
  try {
    return window.localStorage.getItem(STORAGE_KEY) ?? "{}";
  } catch {
    return "{}";
  }
}

function getServerFavoritesSnapshot() {
  return "{}";
}

function BagIcon({ added }: { added: boolean }) {
  return (
    <svg aria-hidden="true" fill="none" viewBox="0 0 24 24">
      <path
        d="M5.2 9.2h13.6l-1 9.6H6.2l-1-9.6Z"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="1.8"
      />
      <path
        d="M8.8 9.2V7a3.2 3.2 0 0 1 6.4 0v2.2"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="1.8"
      />
      {added ? (
        <path
          d="m9.4 14 1.7 1.7 3.6-3.8"
          stroke="currentColor"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="1.9"
        />
      ) : null}
    </svg>
  );
}

function StarIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20">
      <path
        d="M10 1.8l2.45 4.96 5.47.8-3.96 3.86.94 5.45L10 14.3l-4.9 2.57.94-5.45-3.96-3.86 5.47-.8L10 1.8Z"
        fill="currentColor"
      />
    </svg>
  );
}

export function CustomerBestsellersCarousel({ items }: CustomerBestsellersCarouselProps) {
  const trackRef = useRef<HTMLUListElement>(null);
  const [canScrollBack, setCanScrollBack] = useState(false);
  const [canScrollForward, setCanScrollForward] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [addedIds, setAddedIds] = useState<Record<string, boolean>>({});
  const addTimersRef = useRef<Record<string, ReturnType<typeof setTimeout>>>({});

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

  useEffect(() => {
    const timers = addTimersRef.current;
    return () => {
      Object.values(timers).forEach(clearTimeout);
    };
  }, []);

  const updateScrollState = useCallback(() => {
    const track = trackRef.current;
    if (!track) return;

    const maxScroll = Math.max(0, track.scrollWidth - track.clientWidth);
    setCanScrollBack(track.scrollLeft > 2);
    setCanScrollForward(track.scrollLeft < maxScroll - 2);

    if (maxScroll <= 2) {
      setActiveIndex(0);
      return;
    }

    const firstCard = track.firstElementChild as HTMLElement | null;
    const step = firstCard ? firstCard.offsetWidth + 14 : track.clientWidth / Math.max(1, items.length);
    const nextIndex = Math.min(items.length - 1, Math.max(0, Math.round(track.scrollLeft / Math.max(1, step))));
    setActiveIndex(nextIndex);
  }, [items.length]);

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
  }, [updateScrollState]);

  function scrollByDirection(direction: -1 | 1) {
    const track = trackRef.current;
    if (!track) return;
    track.scrollBy({ left: direction * track.clientWidth * 0.78, behavior: "smooth" });
  }

  function scrollToIndex(index: number) {
    const track = trackRef.current;
    if (!track) return;
    const target = track.children.item(index) as HTMLElement | null;
    if (!target) return;
    track.scrollTo({ left: target.offsetLeft - track.offsetLeft, behavior: "smooth" });
  }

  function toggleFavorite(id: string) {
    const next = { ...favorites, [id]: !favorites[id] };
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      window.dispatchEvent(new Event(STORAGE_EVENT));
    } catch {
      // Ignore storage errors in restricted browsing contexts.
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

  return (
    <div className={styles.layout}>
      <div className={styles.intro}>
        <div>
          <p className={styles.eyebrow}>Our Favorites</p>
          <h2 className={styles.title} id="our-favorites-title">
            Bestsellers
          </h2>
          <p className={styles.description}>
            The most loved fragrances, chosen by our customers.
          </p>
        </div>

        <Link className={styles.viewAllButton} href="/shop">
          <span>View Bestsellers</span>
          <span aria-hidden="true">→</span>
        </Link>
      </div>

      <div className={styles.stageWrap}>
        <div className={styles.carouselStage}>
          {canScrollBack && (
            <button
              aria-label="Scroll bestsellers left"
              className={`${styles.navArrow} ${styles.navArrowLeft}`}
              onClick={() => scrollByDirection(-1)}
              type="button"
            >
              <span aria-hidden="true">←</span>
            </button>
          )}

          <ul
            aria-label="Customer bestseller fragrances"
            className={styles.track}
            ref={trackRef}
          >
            {items.map((item) => {
              const isFavorite = Boolean(favorites[item.id]);
              const isAdded = Boolean(addedIds[item.id]);

              return (
                <li className={styles.item} key={item.id}>
                  <article className={styles.card}>
                    <div className={styles.visual}>
                      <Link
                        aria-label={`Explore ${item.name}`}
                        className={styles.visualLink}
                        href="/shop"
                      >
                        <FallbackImage
                          alt={item.alt}
                          className={styles.image}
                          fill
                          sizes="(max-width: 600px) 72vw, (max-width: 1050px) 36vw, 21vw"
                          src={item.image}
                        />
                      </Link>
                      <span className={styles.tagBadge}>{item.tag}</span>
                      <button
                        aria-label={`${isFavorite ? "Remove" : "Add"} ${item.name} ${isFavorite ? "from" : "to"} favorites`}
                        aria-pressed={isFavorite}
                        className={styles.favoriteButton}
                        onClick={() => toggleFavorite(item.id)}
                        type="button"
                      >
                        <HeartIcon filled={isFavorite} />
                      </button>
                    </div>

                    <div className={styles.body}>
                      <div className={styles.metaRow}>
                        <span className={styles.house}>{item.house}</span>
                        <span
                          aria-label={`Rated ${item.rating.toFixed(1)} out of 5`}
                          className={styles.rating}
                        >
                          <StarIcon />
                          <span>{item.rating.toFixed(1)}</span>
                        </span>
                      </div>

                      <h3 className={styles.cardTitle}>
                        <Link href="/shop">{item.name}</Link>
                      </h3>
                      <p className={styles.notes}>{item.notes}</p>

                      <div className={styles.footerRow}>
                        <div className={styles.priceGroup}>
                          <strong className={styles.price}>{item.price}</strong>
                          <span className={styles.size}>{item.size}</span>
                        </div>

                        <button
                          aria-label={`Add ${item.name} to bag`}
                          className={`${styles.bagButton} ${isAdded ? styles.bagButtonAdded : ""}`}
                          onClick={() => handleAddToCart(item.id)}
                          type="button"
                        >
                          <BagIcon added={isAdded} />
                          <span>{isAdded ? "Added" : "Add"}</span>
                        </button>
                      </div>
                    </div>
                  </article>
                </li>
              );
            })}
          </ul>

          {canScrollForward && (
            <button
              aria-label="Scroll bestsellers right"
              className={`${styles.navArrow} ${styles.navArrowRight}`}
              onClick={() => scrollByDirection(1)}
              type="button"
            >
              <span aria-hidden="true">→</span>
            </button>
          )}
        </div>

        {(canScrollBack || canScrollForward) && (
          <div aria-label="Bestsellers slide controls" className={styles.dots} role="group">
            {items.map((item, idx) => (
              <button
                aria-current={idx === activeIndex ? "true" : undefined}
                aria-label={`Go to ${item.name}`}
                className={`${styles.dot} ${idx === activeIndex ? styles.dotActive : ""}`}
                key={item.id}
                onClick={() => scrollToIndex(idx)}
                type="button"
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
