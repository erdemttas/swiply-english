import {
  AccessibilityInfo,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { memo, useEffect, useRef, useState, type ComponentRef } from "react";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import type { ReadingStory } from "./readingStories";

const palette = {
  ink: "#17233F",
  muted: "#647087",
  blue: "#335FC4",
  paper: "#FFFFFF",
  library: "#F8F6FF",
  line: "#E1E3F0",
  mint: "#DFF3E7",
  purple: "#ECE8FC",
  peach: "#FFF0E7",
};
const header = require("../assets/brand/reading-header.png");
const books = [
  {
    id: "little-cafe",
    title: "The Little Café",
    cover: require("../assets/brand/story-little-cafe.png"),
  },
  {
    id: "unexpected-garden",
    title: "An Unexpected Garden",
    cover: require("../assets/brand/story-unexpected-garden.png"),
  },
  {
    id: "night-train",
    title: "The Night Train",
    cover: require("../assets/brand/story-night-train.png"),
  },
  {
    id: "lighthouse",
    title: "The Lighthouse",
    cover: require("../assets/brand/story-lighthouse.png"),
  },
];
const storyCollections = [
  {
    id: "first-steps",
    title: "First Steps",
    caption: "Başlangıç hikâyeleri",
    cover: require("../assets/brand/story-first-steps.png"),
    aspectRatio: 1487 / 1058,
    tint: "#514365",
    shade: "#30283F",
    storyId: "little-cafe",
    active: true,
  },
  {
    id: "everyday-tales",
    title: "Everyday Tales",
    caption: "Günlük hayat",
    cover: require("../assets/brand/story-everyday-tales.png"),
    aspectRatio: 1105 / 1424,
    tint: "#458C83",
    shade: "#163F46",
    storyId: "unexpected-garden",
    active: true,
  },
  {
    id: "life-adventure",
    title: "Life & Adventure",
    caption: "Yolculuk ve macera",
    cover: require("../assets/brand/story-life-adventure.png"),
    aspectRatio: 1105 / 1424,
    tint: "#678C9B",
    shade: "#233F57",
    active: false,
  },
  {
    id: "real-conversations",
    title: "Real Conversations",
    caption: "Doğal İngilizce",
    cover: require("../assets/brand/story-real-conversations.png"),
    aspectRatio: 1105 / 1424,
    tint: "#A26D9D",
    shade: "#553554",
    active: false,
  },
  {
    id: "advanced-stories",
    title: "Advanced Stories",
    caption: "Derinlikli hikâyeler",
    cover: require("../assets/brand/story-advanced-stories.png"),
    aspectRatio: 1105 / 1424,
    tint: "#747EB4",
    shade: "#303958",
    active: false,
  },
];
const sliderCollections = storyCollections.slice(1);
const sliderPositions = sliderCollections.map((_, index) => index).slice(0, -1);
const COLLECTION_GAP = 16;
export type ReadingProgress = Record<
  string,
  { page: number; finished: boolean }
>;

export const StorytimeEntry = memo(function StorytimeEntry({
  onOpen,
}: {
  onOpen: () => void;
}) {
  const featured = storyCollections[0];
  const slider = useRef<ComponentRef<typeof ScrollView>>(null);
  const [sliderWidth, setSliderWidth] = useState(0);
  const [slide, setSlide] = useState(0);
  const slideRef = useRef(0);
  const [reduceMotion, setReduceMotion] = useState(true);
  const cardWidth = Math.max(0, (sliderWidth - COLLECTION_GAP) / 2);
  const cardStride = cardWidth + COLLECTION_GAP;
  useEffect(() => {
    let mounted = true;
    void AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (mounted) setReduceMotion(enabled);
      })
      .catch(() => {});
    const subscription = AccessibilityInfo.addEventListener(
      "reduceMotionChanged",
      setReduceMotion,
    );
    return () => {
      mounted = false;
      subscription.remove();
    };
  }, []);
  useEffect(() => {
    // Preserve the selected pair when the available width changes.
    slider.current?.scrollTo({
      x: slideRef.current * cardStride,
      animated: false,
    });
  }, [cardStride]);
  useEffect(() => {
    // Warm the library's local/Metro image cache before the first tap.
    [header, ...books.map((book) => book.cover)].forEach((asset) => {
      const uri = Image.resolveAssetSource(asset)?.uri;
      if (uri) void Image.prefetch(uri).catch(() => {});
    });
  }, []);
  return (
    <View style={s.entry}>
      <View style={s.entryHeading}>
        <View style={s.flex}>
          <Text accessibilityRole="header" style={s.entryTitle}>
            Storytime
          </Text>
          <Text style={s.entrySubtitle}>
            İngilizce hikâyelerle oku ve dinle.
          </Text>
        </View>
        <Pressable
          onPress={onOpen}
          accessibilityRole="button"
          accessibilityLabel="Tüm Storytime hikâyelerini aç"
          style={({ pressed }) => [s.entryLink, pressed && s.pressed]}
        >
          <Text style={s.entryLinkText}>Tümü</Text>
          <Ionicons
            accessible={false}
            name="arrow-forward"
            size={16}
            color={palette.blue}
          />
        </Pressable>
      </View>
      <CollectionArtwork collection={featured} featured onOpen={onOpen} />
      <View
        onLayout={({ nativeEvent: { layout } }) => setSliderWidth(layout.width)}
        style={s.slider}
      >
        {sliderWidth > 0 && (
          <ScrollView
            ref={slider}
            horizontal
            snapToInterval={cardStride}
            snapToAlignment="start"
            // Keep every swipe to the next card pair; normal deceleration keeps
            // the one-step snap from feeling like an abrupt jump.
            disableIntervalMomentum
            decelerationRate="normal"
            directionalLockEnabled
            bounces={false}
            overScrollMode="never"
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={s.sliderTrack}
            scrollEventThrottle={32}
            onScroll={({ nativeEvent }) => {
              // Ignore a resize's clamped offset until the new layout is applied.
              if (Math.abs(nativeEvent.layoutMeasurement.width - sliderWidth) > 1)
                return;
              const index = Math.max(
                0,
                Math.min(
                  sliderPositions.length - 1,
                  Math.round(nativeEvent.contentOffset.x / cardStride),
                ),
              );
              if (slideRef.current !== index) {
                slideRef.current = index;
                setSlide(index);
              }
            }}
          >
            {sliderCollections.map((collection) => (
              <View key={collection.id} style={{ width: cardWidth }}>
                <CollectionArtwork collection={collection} onOpen={onOpen} />
              </View>
            ))}
          </ScrollView>
        )}
        <View style={s.sliderFooter}>
          <Text style={s.sliderHint}>Diğer hikâyeler için kaydır</Text>
          <View style={s.sliderDots}>
            {sliderPositions.map((index) => (
              <Pressable
                key={index}
                accessibilityRole="button"
                accessibilityLabel={`${sliderCollections[index].title} ve ${sliderCollections[index + 1].title} kartlarını göster`}
                accessibilityState={{ selected: slide === index }}
                onPress={() => {
                  slider.current?.scrollTo({
                    x: index * cardStride,
                    animated: !reduceMotion,
                  });
                }}
                style={({ pressed }) => [
                  s.sliderDotButton,
                  pressed && s.pressed,
                ]}
              >
                <View
                  style={[s.sliderDot, slide === index && s.sliderDotActive]}
                />
              </Pressable>
            ))}
          </View>
        </View>
      </View>
    </View>
  );
});

const CollectionArtwork = memo(function CollectionArtwork({
  collection,
  featured = false,
  onOpen,
}: {
  collection: (typeof storyCollections)[number];
  featured?: boolean;
  onOpen: () => void;
}) {
  return (
    <Pressable
      disabled={!collection.active}
      onPress={onOpen}
      accessibilityRole="button"
      accessibilityLabel={`${collection.title}, ${collection.active ? "hikâyeleri aç" : "şu an aktif değil"}`}
      accessibilityState={{ disabled: !collection.active }}
      style={({ pressed }) => [
        featured ? s.featuredCard : s.collectionCard,
        pressed && s.pressed,
      ]}
    >
      <View
        style={[
          s.artwork,
          featured && s.featuredArtwork,
          !featured && s.collectionArtwork,
          { aspectRatio: collection.aspectRatio },
        ]}
      >
        <Image
          source={collection.cover}
          resizeMode={featured ? "contain" : "cover"}
          resizeMethod="resize"
          fadeDuration={0}
          accessible={false}
          style={s.artImage}
        />
        {featured ? (
          <LinearGradient
            pointerEvents="none"
            accessible={false}
            // Use the same native renderer as the lower cards. A bitmap inside
            // an SVG mask can leave the scrim empty when Android redraws it.
            colors={[
              `${collection.shade}FA`,
              `${collection.shade}E6`,
              `${collection.shade}B8`,
              `${collection.tint}5C`,
              `${collection.tint}1A`,
              `${collection.tint}00`,
            ]}
            locations={[0, 0.18, 0.38, 0.56, 0.76, 1]}
            start={{ x: 0, y: 1 }}
            end={{ x: 1, y: 0 }}
            style={s.featuredShade}
          />
        ) : (
          <LinearGradient
            pointerEvents="none"
            colors={[
              `${collection.tint}00`,
              `${collection.tint}00`,
              `${collection.tint}38`,
              `${collection.shade}C7`,
              `${collection.shade}F0`,
            ]}
            locations={[0, 0.4, 0.6, 0.82, 1]}
            style={StyleSheet.absoluteFill}
          />
        )}
        <View
          pointerEvents="none"
          style={[s.artCopy, featured && s.featuredCopy]}
        >
          <Text style={featured ? s.featuredTitle : s.collectionTitle}>
            {collection.title}
          </Text>
          <Text style={s.collectionCaption}>
            {collection.active ? collection.caption : "Şu an aktif değil"}
          </Text>
          {featured && (
            <View style={s.readAction}>
              <Text style={s.readActionText}>Hikâyeleri keşfet</Text>
              <Ionicons
                accessible={false}
                name="arrow-forward"
                size={15}
                color={palette.paper}
              />
            </View>
          )}
        </View>
        {!collection.active && (
          <View pointerEvents="none" style={s.collectionLock}>
            <Ionicons
              accessible={false}
              name="lock-closed-outline"
              size={14}
              color={palette.paper}
            />
          </View>
        )}
      </View>
    </Pressable>
  );
});

export default function StorytimeLibrary({
  stories,
  progress,
  ready,
  saveError,
  onSelect,
  onClose,
}: {
  stories: ReadingStory[];
  progress: ReadingProgress;
  ready: boolean;
  saveError: boolean;
  onSelect: (story: ReadingStory) => void;
  onClose: () => void;
}) {
  return (
    <SafeAreaView
      edges={["top", "bottom", "left", "right"]}
      style={s.systemSafe}
    >
      <View style={s.screen}>
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={s.libraryContent}
        >
          <View style={s.landscape}>
            <Image
              source={header}
              fadeDuration={0}
              resizeMethod="resize"
              style={s.landscapeImage}
              resizeMode="cover"
              accessible={false}
            />
            <View pointerEvents="none" style={s.headerCopy}>
              <Text style={s.libraryEyebrow}>STORYTIME</Text>
              <Text accessibilityRole="header" style={s.libraryTitle}>
                Collection of Stories
              </Text>
            </View>
            <View style={s.topbar}>
              <Pressable
                onPress={onClose}
                accessibilityRole="button"
                accessibilityLabel="Ana sayfaya dön"
                style={({ pressed }) => [s.back, pressed && s.pressed]}
              >
                <Ionicons name="chevron-back" size={24} color={palette.ink} />
              </Pressable>
            </View>
          </View>
          <View style={s.shelf}>
            <View style={s.grid}>
              {books.map((book) => {
                const story = stories.find((item) => item.id === book.id);
                const saved = progress[book.id];
                const disabled = !story || !ready;
                return (
                  <Pressable
                    key={book.id}
                    disabled={disabled}
                    onPress={() => {
                      if (story) onSelect(story);
                    }}
                    accessibilityRole="button"
                    accessibilityState={{ disabled }}
                    accessibilityLabel={`${book.title}, ${story ? `${story.pages.length} sayfa, ${saved?.finished ? "tekrar oku" : "hikâyeyi aç"}` : "yakında"}`}
                    style={({ pressed }) => [s.bookItem, pressed && s.pressed]}
                  >
                    <View style={s.bookObject}>
                      <View style={s.backCover} />
                      <View style={s.pageBlock} />
                      <View style={s.pageLineOne} />
                      <View style={s.pageLineTwo} />
                      <View style={s.coverFrame}>
                        <Image
                          source={book.cover}
                          fadeDuration={0}
                          resizeMethod="resize"
                          resizeMode="cover"
                          style={s.coverImage}
                          accessible={false}
                        />
                        <View pointerEvents="none" style={s.spine} />
                        {!story && (
                          <View style={s.comingPill}>
                            <Text style={s.comingText}>Yakında</Text>
                          </View>
                        )}
                        {saved?.finished && (
                          <View style={s.finishedPill}>
                            <Ionicons
                              accessible={false}
                              name="checkmark"
                              size={14}
                              color={palette.blue}
                            />
                            <Text style={s.comingText}>Okundu</Text>
                          </View>
                        )}
                      </View>
                    </View>
                    <Text style={s.bookTitle}>{book.title}</Text>
                    <Text style={s.bookMeta}>
                      {story ? `${story.pages.length} Pages` : "Coming soon"}
                    </Text>
                    {saved && !saved.finished && story && (
                      <Text style={s.resume}>
                        {saved.page + 1}. sayfadan devam et
                      </Text>
                    )}
                  </Pressable>
                );
              })}
            </View>
            {saveError && (
              <Text accessibilityRole="alert" style={s.error}>
                Okuma ilerlemesi bu cihazda kaydedilemedi.
              </Text>
            )}
          </View>
        </ScrollView>
      </View>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  pressed: { opacity: 0.7 },
  entry: {
    marginTop: 24,
    paddingTop: 24,
    borderTopWidth: 1,
    borderTopColor: palette.line,
    gap: 16,
  },
  entryHeading: { flexDirection: "row", gap: 12, alignItems: "center" },
  entryLink: {
    minHeight: 44,
    paddingHorizontal: 4,
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  entryLinkText: { color: palette.blue, fontSize: 13, fontWeight: "800" },
  headingSymbol: {
    width: 48,
    height: 48,
    backgroundColor: "#E7EDFE",
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  entryTitle: {
    fontSize: 25,
    fontWeight: "900",
    color: palette.ink,
    letterSpacing: -0.6,
  },
  entrySubtitle: {
    fontSize: 13,
    lineHeight: 19,
    color: palette.muted,
    marginTop: 3,
  },
  featuredCard: { width: "100%" },
  collectionCard: { width: "100%" },
  artwork: { width: "100%", overflow: "visible" },
  featuredArtwork: {
    borderBottomLeftRadius: 24,
    borderBottomRightRadius: 24,
    overflow: "hidden",
  },
  // Inset the native scrim from the PNG's transparent, irregular edges.
  // Its diagonal fade covers the copy and extends toward the right meerkat.
  featuredShade: {
    position: "absolute",
    top: "40%",
    bottom: "1.5%",
    left: "1.5%",
    right: "9%",
    borderTopLeftRadius: 28,
    borderTopRightRadius: 72,
    borderBottomLeftRadius: 18,
    borderBottomRightRadius: 36,
  },
  collectionArtwork: {
    borderRadius: 20,
    overflow: "hidden",
    backgroundColor: palette.purple,
  },
  artImage: { position: "absolute", width: "100%", height: "100%" },
  artCopy: {
    position: "absolute",
    left: 14,
    right: 12,
    bottom: 16,
    gap: 4,
  },
  featuredCopy: { left: "10%", right: "12%", bottom: "14%" },
  featuredTitle: {
    color: palette.paper,
    fontSize: 26,
    lineHeight: 31,
    fontWeight: "900",
    letterSpacing: -0.5,
    textShadowColor: "rgba(24,20,40,0.3)",
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 4,
  },
  collectionLabelRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
  },
  collectionBadgeText: {
    color: palette.paper,
    fontSize: 11,
    lineHeight: 16,
    fontWeight: "800",
    letterSpacing: 0.5,
  },
  slider: { gap: 4, marginTop: -6 },
  sliderTrack: {
    paddingVertical: 4,
    gap: COLLECTION_GAP,
  },
  sliderFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    columnGap: 8,
  },
  sliderHint: { color: palette.muted, fontSize: 12, lineHeight: 18, flex: 1 },
  sliderDots: { flexDirection: "row" },
  sliderDotButton: {
    width: 48,
    height: 48,
    alignItems: "center",
    justifyContent: "center",
  },
  sliderDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: "#C5CDDF",
  },
  sliderDotActive: { width: 22, backgroundColor: palette.blue },
  collectionTitle: {
    color: palette.paper,
    fontSize: 16,
    lineHeight: 20,
    fontWeight: "900",
    letterSpacing: -0.2,
    textShadowColor: "rgba(16,29,43,0.24)",
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  collectionLock: {
    position: "absolute",
    top: 12,
    right: 12,
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(32,40,66,0.4)",
  },
  collectionCaption: {
    color: palette.paper,
    fontSize: 12,
    lineHeight: 17,
  },
  readAction: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    marginTop: 5,
  },
  readActionText: {
    color: palette.paper,
    fontSize: 12,
    lineHeight: 18,
    fontWeight: "700",
  },
  levels: { flexDirection: "row", gap: 10, flexWrap: "wrap" },
  level: { flex: 1, minWidth: 90, borderRadius: 20, padding: 12, gap: 6 },
  levelTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 8,
  },
  levelLetter: { fontSize: 29, fontWeight: "900", color: palette.blue },
  levelLabel: { color: palette.ink, fontSize: 13, fontWeight: "900" },
  levelCaption: { color: palette.muted, fontSize: 11, lineHeight: 16 },
  levelStatus: {
    color: palette.blue,
    fontSize: 10,
    fontWeight: "800",
    lineHeight: 15,
    marginTop: 6,
  },
  inactiveText: { color: palette.muted },
  systemSafe: { flex: 1, backgroundColor: "#000000" },
  screen: { flex: 1, backgroundColor: palette.library },
  libraryContent: { paddingBottom: 40 },
  landscape: { width: "100%", height: 160, backgroundColor: palette.library },
  landscapeImage: { width: "100%", height: "100%" },
  headerCopy: {
    position: "absolute",
    top: 46,
    left: 74,
    right: 74,
    alignItems: "center",
  },
  topbar: {
    position: "absolute",
    top: 12,
    left: 20,
    right: 20,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  back: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: "rgba(255,255,255,0.94)",
    alignItems: "center",
    justifyContent: "center",
  },
  levelPill: {
    borderRadius: 18,
    backgroundColor: "rgba(255,255,255,0.94)",
    paddingVertical: 10,
    paddingHorizontal: 14,
  },
  pillText: { fontSize: 12, fontWeight: "900", color: palette.ink },
  shelf: {
    width: "100%",
    maxWidth: 640,
    alignSelf: "center",
    paddingHorizontal: 24,
    paddingTop: 14,
  },
  libraryEyebrow: {
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 2,
    color: "#745A83",
    marginBottom: 4,
    fontStyle: "italic",
    textAlign: "center",
  },
  libraryTitle: {
    fontSize: 23,
    fontWeight: "800",
    color: "#2E405F",
    fontFamily: "serif",
    fontStyle: "italic",
    letterSpacing: -0.2,
    marginBottom: 0,
    textAlign: "center",
  },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    rowGap: 28,
  },
  bookItem: { width: "45.5%", alignItems: "stretch" },
  bookObject: {
    width: "100%",
    aspectRatio: 0.77,
    marginBottom: 12,
    borderTopLeftRadius: 7,
    borderTopRightRadius: 18,
    borderBottomLeftRadius: 6,
    borderBottomRightRadius: 23,
  },
  backCover: {
    zIndex: 0,
    position: "absolute",
    top: 6,
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: "#273345",
    borderTopLeftRadius: 7,
    borderTopRightRadius: 18,
    borderBottomLeftRadius: 6,
    borderBottomRightRadius: 23,
  },
  pageBlock: {
    zIndex: 1,
    position: "absolute",
    left: 3,
    right: 1,
    top: 8,
    bottom: 5,
    backgroundColor: palette.paper,
    borderTopRightRadius: 16,
    borderBottomRightRadius: 20,
    borderBottomLeftRadius: 3,
  },
  pageLineOne: {
    zIndex: 2,
    position: "absolute",
    bottom: 8,
    left: 7,
    right: 12,
    height: 1,
    backgroundColor: "#D6DCE4",
  },
  pageLineTwo: {
    zIndex: 2,
    position: "absolute",
    bottom: 11,
    left: 7,
    right: 11,
    height: 1,
    backgroundColor: "#E5E8ED",
  },
  coverFrame: {
    zIndex: 3,
    position: "absolute",
    left: 0,
    right: 0,
    top: 0,
    bottom: 13,
    borderTopLeftRadius: 7,
    borderTopRightRadius: 17,
    borderBottomLeftRadius: 5,
    borderBottomRightRadius: 21,
    overflow: "hidden",
    backgroundColor: palette.line,
  },
  coverImage: { width: "100%", height: "100%" },
  spine: {
    position: "absolute",
    top: 0,
    bottom: 0,
    left: 7,
    width: 3,
    backgroundColor: "rgba(25,33,53,0.1)",
    borderRightWidth: 1,
    borderRightColor: "rgba(255,255,255,0.22)",
  },
  comingPill: {
    position: "absolute",
    right: 8,
    top: 8,
    borderRadius: 10,
    backgroundColor: "rgba(255,255,255,0.94)",
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  finishedPill: {
    position: "absolute",
    right: 8,
    top: 8,
    borderRadius: 10,
    backgroundColor: palette.paper,
    paddingHorizontal: 8,
    paddingVertical: 5,
    flexDirection: "row",
    gap: 3,
    alignItems: "center",
  },
  comingText: { color: palette.blue, fontWeight: "800", fontSize: 10 },
  bookTitle: {
    fontSize: 14,
    fontWeight: "700",
    color: palette.ink,
    textAlign: "center",
    lineHeight: 19,
    paddingHorizontal: 2,
  },
  bookMeta: {
    color: palette.muted,
    fontSize: 12,
    lineHeight: 18,
    marginTop: 5,
    textAlign: "center",
  },
  resume: {
    color: palette.blue,
    fontSize: 10,
    lineHeight: 16,
    textAlign: "center",
    marginTop: 3,
  },
  error: { color: "#A32C36", marginTop: 20, fontSize: 13, lineHeight: 20 },
});
