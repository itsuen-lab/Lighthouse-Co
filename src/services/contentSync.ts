/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { doc, onSnapshot, setDoc, getDoc, serverTimestamp } from "firebase/firestore";
import { db, auth, OperationType, handleFirestoreError, formatFirestoreErrorForUser } from "../firebase.ts";
import { SiteContent, INITIAL_CONTENT, DEFAULT_NAV_ITEMS } from "../data/content.ts";
import { resolveAssetUrl, formatGoogleDriveImageUrl } from "../utils/assets.ts";

export const CONTENT_COLLECTION = "site_content";
export const CONTENT_DOC_ID = "main";
const CONTENT_DOC_PATH = `${CONTENT_COLLECTION}/${CONTENT_DOC_ID}`;
const MAX_DOC_BYTES = 950_000;

export interface CloudStatusResult {
  connected: boolean;
  filmCount: number;
  updatedAt?: string;
  error?: string;
  authEmail?: string | null;
  isAdminSignedIn?: boolean;
}

export const getContentDocRef = () => {
  if (!db) return null;
  try {
    return doc(db, CONTENT_COLLECTION, CONTENT_DOC_ID);
  } catch (err) {
    console.warn("Failed to create Firestore doc reference:", err);
    return null;
  }
};

/**
 * Normalizes any raw data into a strictly valid SiteContent object.
 * Guaranteed never to throw on unexpected types, nulls, or invalid data.
 */
export function normalizeContent(raw: any): SiteContent {
  if (!raw || typeof raw !== "object") {
    return INITIAL_CONTENT;
  }

  const cleanedRaw = { ...raw };
  // Strip server-side Firestore Timestamp fields before local caching/editing
  delete cleanedRaw.serverUpdatedAt;

  const base: SiteContent = {
    ...INITIAL_CONTENT,
    ...cleanedRaw,
  };

  // 1. Validate & sanitize films
  if (!Array.isArray(base.films) || base.films.length === 0) {
    base.films = INITIAL_CONTENT.films;
  } else {
    const validFilms = base.films
      .filter((f) => f && typeof f === "object" && typeof f.id === "string")
      .map((f) => {
        const film = { ...f };
        if (film.heroImage && typeof film.heroImage === "string") {
          film.heroImage = formatGoogleDriveImageUrl(film.heroImage);
        }
        if (film.posterImage && typeof film.posterImage === "string") {
          film.posterImage = formatGoogleDriveImageUrl(film.posterImage);
        }
        if (film.mainArtworkImage && typeof film.mainArtworkImage === "string") {
          film.mainArtworkImage = formatGoogleDriveImageUrl(film.mainArtworkImage);
        }

        if (
          film.id === "celine" &&
          (!film.posterImage ||
            typeof film.posterImage !== "string" ||
            film.posterImage.includes("images.unsplash.com/photo-1485846234645"))
        ) {
          film.posterImage = resolveAssetUrl("/assets/aistudio/___________________________________________2_5ecc6cfd.jpg");
        }

        if (typeof (film as any).artworkDesigner === "string") {
          film.artworkDesigner = (film as any).artworkDesigner.trim();
        }

        if (typeof (film as any).bylinePrefix === "string") {
          film.bylinePrefix = (film as any).bylinePrefix.trim();
        }

        if (typeof (film as any).directorLabel === "string") {
          film.directorLabel = (film as any).directorLabel.trim();
        }

        if (Array.isArray((film as any).programFilmIds)) {
          film.programFilmIds = (film as any).programFilmIds
            .filter((id: any) => typeof id === "string" && id.trim())
            .map((id: string) => id.trim());
        }

        if (Array.isArray(film.artworks)) {
          film.artworks = film.artworks
            .map((art: any) => {
              if (typeof art === "string") {
                const trimmed = art.trim();
                return trimmed ? { imageUrl: formatGoogleDriveImageUrl(trimmed), type: "메인/오리지널 포스터", showInMain: false } : null;
              }
              if (art && typeof art === "object") {
                const img = typeof art.imageUrl === "string" ? art.imageUrl : "";
                return {
                  id: typeof art.id === "string" ? art.id : undefined,
                  imageUrl: formatGoogleDriveImageUrl(img),
                  type: typeof art.type === "string" && art.type.trim() ? art.type.trim() : "메인/오리지널 포스터",
                  title: typeof art.title === "string" ? art.title : "",
                  caption: typeof art.caption === "string" ? art.caption : "",
                  designer: typeof art.designer === "string" ? art.designer : undefined,
                  showInMain: typeof art.showInMain === "boolean" ? art.showInMain : false,
                };
              }
              return null;
            })
            .filter(Boolean) as any[];
        }

        if (typeof film.showInMainArtworks !== "boolean") {
          film.showInMainArtworks = false;
        }

        return film;
      });

    base.films = validFilms.length > 0 ? validFilms : INITIAL_CONTENT.films;
  }

  // 2. Validate & sanitize featured list (must be array of string IDs)
  if (!Array.isArray(base.featured) || base.featured.length === 0) {
    base.featured = INITIAL_CONTENT.featured;
  } else {
    const rawFeaturedList = base.featured as any[];
    const validFeatured = rawFeaturedList
      .map((item: any) => (typeof item === "string" ? item.trim() : item?.id ? String(item.id).trim() : ""))
      .filter((id: string) => id.length > 0);

    base.featured = validFeatured.length > 0 ? validFeatured : INITIAL_CONTENT.featured;
  }

  // 3. Validate & sanitize promos
  if (!Array.isArray(base.promos) || base.promos.length === 0) {
    base.promos = INITIAL_CONTENT.promos;
  } else {
    const validPromos = base.promos
      .filter((p) => p && typeof p === "object" && typeof p.id === "string")
      .map((p) => ({
        ...p,
        image: typeof p.image === "string" ? formatGoogleDriveImageUrl(p.image) : p.image,
        titleLines: Array.isArray(p.titleLines)
          ? p.titleLines.map(String)
          : [(p as any).title || "SPECIAL PROJECT"],
        visible: p.visible !== false,
      }));

    base.promos = validPromos.length > 0 ? validPromos : INITIAL_CONTENT.promos;
  }

  // 4. Validate & sanitize navItems
  if (!Array.isArray(base.navItems) || base.navItems.length === 0) {
    base.navItems = DEFAULT_NAV_ITEMS;
  } else {
    const validNav = base.navItems.filter(
      (n) => n && typeof n === "object" && typeof n.id === "string" && typeof n.label === "string"
    );
    base.navItems = validNav.length > 0 ? validNav : DEFAULT_NAV_ITEMS;
  }

  // 5. Visibility and contact metadata
  base.promosVisible = base.promosVisible !== false;
  base.artworksVisible = base.artworksVisible !== false;
  if (!Array.isArray(base.mainArtworkIds) || base.mainArtworkIds.length === 0) {
    base.mainArtworkIds = INITIAL_CONTENT.mainArtworkIds || [];
  } else {
    base.mainArtworkIds = (base.mainArtworkIds as any[])
      .map((item) => (typeof item === "string" ? item.trim() : item?.id ? String(item.id).trim() : ""))
      .filter((id) => id.length > 0);
  }

  const initialContact = INITIAL_CONTENT.contact || {
    email: "keeper@lighthouse.re.kr",
    youtubeUrl: "https://www.youtube.com/channel/UCZGkkk92ozbMX4Zo3WYCSbg",
    instagramUrl: "https://www.instagram.com/filmlighthouse",
    xUrl: "https://x.com/filmxlighthouse",
    inquiryEndpoint: "https://script.google.com/macros/s/AKfycbx5J9UTRPe0IM9mRuEUbhs9fjDnJOZgqgiGfTlD9DyQEOpJ-TDCTArqym1iRo3o-_qVqg/exec",
  };

  const rawContact = (base.contact && typeof base.contact === "object" ? base.contact : {}) as any;
  base.contact = {
    email: typeof rawContact.email === "string" ? rawContact.email : initialContact.email,
    youtubeUrl: typeof rawContact.youtubeUrl === "string" ? rawContact.youtubeUrl : initialContact.youtubeUrl,
    instagramUrl: typeof rawContact.instagramUrl === "string" ? rawContact.instagramUrl : initialContact.instagramUrl,
    xUrl: typeof rawContact.xUrl === "string" ? rawContact.xUrl : initialContact.xUrl,
    inquiryEndpoint: typeof rawContact.inquiryEndpoint === "string" ? rawContact.inquiryEndpoint : initialContact.inquiryEndpoint,
  };

  const rawDirector = (base.director && typeof base.director === "object" ? base.director : {}) as any;
  base.director = {
    photo: typeof rawDirector.photo === "string" ? formatGoogleDriveImageUrl(rawDirector.photo) : INITIAL_CONTENT.director.photo,
    quote: typeof rawDirector.quote === "string" ? rawDirector.quote : INITIAL_CONTENT.director.quote,
    name: typeof rawDirector.name === "string" ? rawDirector.name : INITIAL_CONTENT.director.name,
  };

  const defaultAbout = INITIAL_CONTENT.about || {
    ko: "라이트하우스는 예술영화관 프로그래머에 의해 설립된 영화 수입/배급사입니다.\n\n영화 프로그램의 맥락을 배급과 연결 시켜, 동시대 관객들에게 가장 유효한 영화를 선보입니다.\n\n가장 영화적인 언어를 마케팅에 적용해 영화 산업의 저변을 확대하고, 새로운 경험을 발명합니다.",
    en: "Lighthouse Co. is a Korean art-house film distributor founded on extensive experience in cinema programming and film festival planning. The team is led by former theater programmers and includes in-house design and marketing staff, as well as a studio capable of DCP production. We are committed to introducing each film with care, respecting both its context and the environment in which it is screened.",
  };
  const rawAbout = (base.about && typeof base.about === "object" ? base.about : {}) as any;
  base.about = {
    ko: typeof rawAbout.ko === "string" ? rawAbout.ko : defaultAbout.ko,
    en: typeof rawAbout.en === "string" ? rawAbout.en : defaultAbout.en,
  };

  const defaultLogo = INITIAL_CONTENT.logo || {
    whiteLogoUrl: "/assets/aistudio/Lighthouse_WHITE_783a3cff.png",
    blackLogoUrl: "/assets/aistudio/Lighthouse_BLACK_cb3958b4.png",
    description: "LIGHTHOUSE BRAND WORDMARK (PNG TRANSPARENT)",
  };
  const rawLogo = (base.logo && typeof base.logo === "object" ? base.logo : {}) as any;
  base.logo = {
    whiteLogoUrl: typeof rawLogo.whiteLogoUrl === "string" && rawLogo.whiteLogoUrl.trim()
      ? formatGoogleDriveImageUrl(rawLogo.whiteLogoUrl.trim())
      : defaultLogo.whiteLogoUrl,
    blackLogoUrl: typeof rawLogo.blackLogoUrl === "string" && rawLogo.blackLogoUrl.trim()
      ? formatGoogleDriveImageUrl(rawLogo.blackLogoUrl.trim())
      : defaultLogo.blackLogoUrl,
    description: typeof rawLogo.description === "string" ? rawLogo.description : defaultLogo.description,
  };

  // 6. Validate & sanitize directorNotes
  base.directorNotesVisible = base.directorNotesVisible !== false;
  if (Array.isArray(base.directorNotes) && base.directorNotes.length > 0) {
    base.directorNotes = base.directorNotes
      .filter((n) => n && typeof n === "object" && typeof n.id === "string")
      .map((n, idx) => ({
        id: n.id || `note-${idx + 1}`,
        quote: typeof n.quote === "string" ? n.quote : "",
        photo: typeof n.photo === "string" ? formatGoogleDriveImageUrl(n.photo) : "",
        directorName: typeof n.directorName === "string" ? n.directorName.trim() : "",
        filmTitle: typeof n.filmTitle === "string" ? n.filmTitle.trim() : "",
        visible: n.visible !== false,
      }));
  } else {
    base.directorNotes = [
      {
        id: "note-1",
        quote: base.director.quote || "Photography is truth. The cinema is truth twenty-four times per second.",
        photo: base.director.photo || "",
        directorName: base.director.name || "Jean-Luc Godard",
        filmTitle: "",
        visible: true,
      },
    ];
  }

  const firstVisibleNote = base.directorNotes.find((n) => n.visible !== false) || base.directorNotes[0];
  if (firstVisibleNote) {
    base.director = {
      photo: firstVisibleNote.photo || "",
      quote: firstVisibleNote.quote || "",
      name: firstVisibleNote.directorName || "",
    };
  }

  // 7. Validate & sanitize journalPosts
  base.journalVisible = base.journalVisible !== false;
  if (Array.isArray(base.journalPosts) && base.journalPosts.length > 0) {
    base.journalPosts = base.journalPosts
      .filter((p) => p && typeof p === "object" && typeof p.id === "string")
      .map((p, idx) => ({
        id: p.id || `journal-${idx + 1}`,
        title: typeof p.title === "string" ? p.title.trim() : "Untitled",
        subtitle: typeof p.subtitle === "string" ? p.subtitle.trim() : "",
        date: typeof p.date === "string" ? p.date.trim() : new Date().toISOString().slice(0, 10).replace(/-/g, "."),
        category: typeof p.category === "string" ? p.category.trim() : "ESSAY",
        tags: Array.isArray(p.tags)
          ? p.tags.filter((t: any) => typeof t === "string" && t.trim()).map((t: string) => t.trim().replace(/^#/, ""))
          : typeof p.tags === "string"
          ? (p.tags as string).split(/[,#\s]+/).map((t: string) => t.trim()).filter(Boolean)
          : [],
        imageUrl: typeof p.imageUrl === "string" ? formatGoogleDriveImageUrl(p.imageUrl) : "",
        content: typeof p.content === "string" ? p.content : "",
        author: typeof p.author === "string" ? p.author.trim() : "LIGHTHOUSE",
        visibleOnMain: typeof p.visibleOnMain === "boolean" ? p.visibleOnMain : p.visible !== false,
        visibleOnBoard: typeof p.visibleOnBoard === "boolean" ? p.visibleOnBoard : p.visible !== false,
        visible: (typeof p.visibleOnMain === "boolean" ? p.visibleOnMain : p.visible !== false) ||
                 (typeof p.visibleOnBoard === "boolean" ? p.visibleOnBoard : p.visible !== false),
      }));
  } else if (!Array.isArray(base.journalPosts)) {
    base.journalPosts = INITIAL_CONTENT.journalPosts || [];
  }

  return base;
}

export function getStoredLocalContent(): SiteContent | null {
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      const saved = window.localStorage.getItem("lighthouse_content");
      if (saved) {
        if (
          saved.includes("images.unsplash.com") ||
          saved.includes("ae0c4f96-7ccc-11e7-83c9-6be3df13972a") ||
          (saved.includes('"celine"') && saved.includes('"eureka"') && saved.includes('"contempt"') && !saved.includes('"remake"'))
        ) {
          window.localStorage.removeItem("lighthouse_content");
          return INITIAL_CONTENT;
        }
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === "object") {
          return normalizeContent(parsed);
        }
      }
    }
  } catch {
    // ignore
  }
  return null;
}

/**
 * Subscribes in real-time to Firestore.
 * Always passes local or default content first so render is instant.
 * Then overrides with cloud data as soon as Firestore connects.
 */
export function subscribeToSiteContent(
  onUpdate: (content: SiteContent, isCloud: boolean) => void,
  onError?: (err: Error) => void
): () => void {
  const initialData = getStoredLocalContent() || INITIAL_CONTENT;
  onUpdate(initialData, false);

  const docRef = getContentDocRef();
  if (!docRef) {
    console.warn("Firestore not available; operating in local mode.");
    return () => {};
  }

  try {
    const unsubscribe = onSnapshot(
      docRef,
      (snapshot) => {
        try {
          if (snapshot.exists()) {
            const rawCloud = snapshot.data();
            if (rawCloud && typeof rawCloud === "object") {
              const normalized = normalizeContent(rawCloud);

              try {
                if (typeof window !== "undefined" && window.localStorage) {
                  window.localStorage.setItem("lighthouse_content", JSON.stringify(normalized));
                  window.dispatchEvent(new CustomEvent("lighthouse_content_sync", { detail: normalized }));
                }
              } catch {
                // ignore
              }

              onUpdate(normalized, true);
            }
          }
        } catch (procErr: any) {
          console.warn("Firestore snapshot handling notice:", procErr);
          if (onError) onError(procErr);
        }
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.GET, CONTENT_DOC_PATH);
        } catch (structuredErr) {
          if (onError) onError(structuredErr as Error);
        }
      }
    );

    return unsubscribe;
  } catch (err: any) {
    console.warn("Firestore onSnapshot setup notice:", err?.message || err);
    if (onError) onError(err);
    return () => {};
  }
}

/**
 * Saves site content to Firestore after deep cleaning undefined fields and validating size.
 */
export async function saveSiteContentToCloud(content: SiteContent): Promise<SiteContent> {
  const docRef = getContentDocRef();
  if (!docRef) {
    throw new Error("Firestore 데이터베이스가 초기화되지 않았습니다.");
  }

  const normalized = normalizeContent(content);

  // Deep-clean undefined object keys and strip any stale serverUpdatedAt field
  const sanitized = JSON.parse(
    JSON.stringify(normalized, (key, value) => {
      if (key === "serverUpdatedAt") return undefined;
      return value;
    })
  );

  // Strip any accidental null top-level optional fields
  for (const key of Object.keys(sanitized)) {
    if (sanitized[key] === null) {
      delete sanitized[key];
    }
  }

  const localPayload = {
    ...sanitized,
    featured: (sanitized.featured || INITIAL_CONTENT.featured).slice(0, 50),
    films: (sanitized.films || INITIAL_CONTENT.films).slice(0, 200),
    promos: (sanitized.promos || INITIAL_CONTENT.promos).slice(0, 100),
    navItems: (sanitized.navItems || DEFAULT_NAV_ITEMS).slice(0, 30),
    updatedAt: new Date().toISOString(),
    updatedBy: (auth?.currentUser?.email || "admin").slice(0, 128),
  };

  const payloadBytes = new TextEncoder().encode(JSON.stringify(localPayload)).length;
  if (payloadBytes > MAX_DOC_BYTES) {
    throw new Error(`문서 크기가 Firestore 1MB 제한에 근접했습니다 (${Math.round(payloadBytes / 1024)}KB). 이미지 URL을 외부 링크로 유지해 주세요.`);
  }

  const cloudPayload = {
    ...localPayload,
    serverUpdatedAt: serverTimestamp(),
  };

  try {
    await setDoc(docRef, cloudPayload, { merge: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, CONTENT_DOC_PATH);
  }

  try {
    if (typeof window !== "undefined" && window.localStorage) {
      window.localStorage.setItem("lighthouse_content", JSON.stringify(localPayload));
      window.dispatchEvent(new CustomEvent("lighthouse_content_sync", { detail: localPayload }));
    }
  } catch {
    // ignore
  }

  return localPayload;
}

export async function checkFirestoreStatus(): Promise<CloudStatusResult> {
  const currentEmail = auth?.currentUser?.email || null;
  const isVerifiedEmail = Boolean(auth?.currentUser?.emailVerified);
  try {
    const docRef = getContentDocRef();
    if (!docRef) {
      return {
        connected: false,
        filmCount: 0,
        error: "Firestore 데이터베이스가 초기화되지 않았습니다.",
        authEmail: currentEmail,
        isAdminSignedIn: Boolean(auth?.currentUser && isVerifiedEmail),
      };
    }

    const snap = await getDoc(docRef);
    if (snap.exists()) {
      const d = snap.data();
      return {
        connected: true,
        filmCount: Array.isArray(d.films) ? d.films.length : 0,
        updatedAt: d.updatedAt,
        authEmail: currentEmail,
        isAdminSignedIn: Boolean(auth?.currentUser && isVerifiedEmail),
      };
    }
    return {
      connected: true,
      filmCount: 0,
      authEmail: currentEmail,
      isAdminSignedIn: Boolean(auth?.currentUser && isVerifiedEmail),
    };
  } catch (err) {
    try {
      handleFirestoreError(err, OperationType.GET, CONTENT_DOC_PATH);
    } catch (structuredErr) {
      return {
        connected: false,
        filmCount: 0,
        error: formatFirestoreErrorForUser(structuredErr),
        authEmail: currentEmail,
        isAdminSignedIn: Boolean(auth?.currentUser && isVerifiedEmail),
      };
    }
    return {
      connected: false,
      filmCount: 0,
      error: formatFirestoreErrorForUser(err),
      authEmail: currentEmail,
      isAdminSignedIn: Boolean(auth?.currentUser && isVerifiedEmail),
    };
  }
}
