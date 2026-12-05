import {
  useEffect,
  useCallback,
  useRef,
  useState,
  type ComponentRef,
  type ReactNode,
} from "react";
import {
  AppState,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import {
  SafeAreaProvider,
  SafeAreaView,
  initialWindowMetrics,
} from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Speech from "expo-speech";
import StorytimeLibrary, { StorytimeEntry } from "./StorytimeLibrary";
import {
  normalizeStoryWord,
  readingStories,
  storyGlossary,
  type ReadingStory,
} from "./readingStories";

const c = {
  ink: "#17233F",
  muted: "#596680",
  bg: "#F5F7FF",
  paper: "#FFFFFF",
  blue: "#335FC4",
  purple: "#574BC3",
  line: "#DDE3F0",
  soft: "#EAF0FF",
  green: "#247451",
  mint: "#DFF7EA",
  warm: "#FFF0DF",
};
const STORAGE_KEY = "swiply.reading-demo.v1";
type Progress = Record<string, { page: number; finished: boolean }>;
type Icon = React.ComponentProps<typeof Ionicons>["name"];

function Action({
  icon,
  label,
  onPress,
  primary = false,
  disabled = false,
  selected = false,
}: {
  icon: Icon;
  label: string;
  onPress: () => void;
  primary?: boolean;
  disabled?: boolean;
  selected?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled, selected }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        s.action,
        primary && s.primaryAction,
        selected && s.selectedAction,
        disabled && s.disabled,
        pressed && s.pressed,
      ]}
    >
      <Ionicons
        accessible={false}
        name={icon}
        size={20}
        color={primary ? c.paper : c.blue}
      />
      <Text style={[s.actionText, primary && s.white]}>{label}</Text>
    </Pressable>
  );
}

export default function ReadingSection() {
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [story, setStory] = useState<ReadingStory | null>(null);
  const [progress, setProgress] = useState<Progress>({});
  const [ready, setReady] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const openLibrary = useCallback(() => setLibraryOpen(true), []);
  const closeLibrary = useCallback(() => setLibraryOpen(false), []);
  useEffect(() => {
    let mounted = true;
    void AsyncStorage.getItem(STORAGE_KEY)
      .then((raw) => {
        if (!mounted || !raw) return;
        const parsed: unknown = JSON.parse(raw);
        if (typeof parsed !== "object" || !parsed) return;
        const valid: Progress = {};
        readingStories.forEach((item) => {
          const entry = (parsed as Progress)[item.id];
          if (
            entry &&
            Number.isInteger(entry.page) &&
            entry.page >= 0 &&
            entry.page < item.pages.length &&
            typeof entry.finished === "boolean"
          )
            valid[item.id] = entry;
        });
        setProgress(valid);
      })
      .catch(() => {
        if (mounted) setSaveError(true);
      })
      .finally(() => {
        if (mounted) setReady(true);
      });
    return () => {
      mounted = false;
    };
  }, []);
  useEffect(() => {
    if (!ready) return;
    let mounted = true;
    void AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(progress))
      .then(() => {
        if (mounted) setSaveError(false);
      })
      .catch(() => {
        if (mounted) setSaveError(true);
      });
    return () => {
      mounted = false;
    };
  }, [progress, ready]);
  return (
    <>
      <StorytimeEntry onOpen={openLibrary} />
      <Modal
        visible={libraryOpen}
        animationType="none"
        transparent
        hardwareAccelerated
        presentationStyle="overFullScreen"
        statusBarTranslucent
        navigationBarTranslucent={false}
        onRequestClose={closeLibrary}
      >
        <SafeAreaProvider
          initialMetrics={initialWindowMetrics}
          style={s.modalSurface}
        >
          <StorytimeLibrary
            stories={readingStories}
            progress={progress}
            ready={ready}
            saveError={saveError}
            onSelect={setStory}
            onClose={closeLibrary}
          />
          {story && (
            <StoryReader
              key={story.id}
              story={story}
              initialPage={
                progress[story.id]?.finished ? 0 : progress[story.id]?.page || 0
              }
              onClose={() => setStory(null)}
              onProgress={(page, finished) =>
                setProgress((previous) => ({
                  ...previous,
                  [story.id]: { page, finished },
                }))
              }
            />
          )}
        </SafeAreaProvider>
      </Modal>
    </>
  );
}

function StoryReader({
  story,
  initialPage,
  onClose,
  onProgress,
}: {
  story: ReadingStory;
  initialPage: number;
  onClose: () => void;
  onProgress: (page: number, finished: boolean) => void;
}) {
  const [page, setPage] = useState(initialPage);
  const [translated, setTranslated] = useState<number[]>([]);
  const [listeningOnly, setListeningOnly] = useState(false);
  const [rate, setRate] = useState(1);
  const [speaking, setSpeaking] = useState(false);
  const [activeParagraph, setActiveParagraph] = useState(-1);
  const [activeWord, setActiveWord] = useState<{
    paragraph: number;
    word: number;
  } | null>(null);
  const [selection, setSelection] = useState<{
    word: string;
    paragraph: number;
  } | null>(null);
  const [speechError, setSpeechError] = useState("");
  const [finished, setFinished] = useState(false);
  const generation = useRef(0);
  const mounted = useRef(true);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const voice = useRef<string | undefined>(undefined);
  const paragraphs = story.pages[page];
  const allTranslated = translated.length === paragraphs.length;

  const stop = async () => {
    generation.current += 1;
    setSpeaking(false);
    setActiveParagraph(-1);
    setActiveWord(null);
    await Speech.stop().catch(() => {});
  };
  useEffect(() => {
    mounted.current = true;
    void Speech.getAvailableVoicesAsync()
      .then((voices) => {
        voice.current =
          voices.find((v) => v.language.toLowerCase() === "en-us")
            ?.identifier ||
          voices.find((v) => v.language.toLowerCase().startsWith("en"))
            ?.identifier;
      })
      .catch(() => {});
    const subscription = AppState.addEventListener("change", (state) => {
      if (state !== "active") void stop();
    });
    return () => {
      mounted.current = false;
      generation.current += 1;
      subscription.remove();
      void Speech.stop().catch(() => {});
    };
  }, []);

  const read = async (onlyParagraph?: number, word?: string) => {
    const request = generation.current + 1;
    await stop();
    if (!mounted.current || generation.current !== request) return;
    const run = ++generation.current;
    setSpeechError("");
    setSpeaking(true);
    const indices =
      onlyParagraph === undefined
        ? paragraphs.map((_, index) => index)
        : [onlyParagraph];
    const speakNext = (position: number) => {
      if (!mounted.current || run !== generation.current) return;
      if (position >= indices.length) {
        setSpeaking(false);
        setActiveParagraph(-1);
        setActiveWord(null);
        return;
      }
      const index = indices[position];
      setActiveParagraph(word ? -1 : index);
      setActiveWord(null);
      const spokenText = word || paragraphs[index].en;
      try {
        Speech.speak(spokenText, {
          language: "en-US",
          voice: voice.current,
          rate,
          onBoundary: word
            ? undefined
            : ({ charIndex }: { charIndex: number }) => {
                if (!mounted.current || run !== generation.current) return;
                const before = spokenText.slice(0, charIndex);
                const start = before.search(/[A-Za-z']*$/);
                const wordIndex = spokenText
                  .slice(0, Math.max(0, start))
                  .split(/\s+/)
                  .filter(Boolean).length;
                setActiveWord({ paragraph: index, word: wordIndex });
              },
          onDone: () => speakNext(position + 1),
          onError: () => {
            if (!mounted.current || run !== generation.current) return;
            setSpeaking(false);
            setActiveParagraph(-1);
            setActiveWord(null);
            setSpeechError(
              "Ses başlatılamadı. Telefonunun metin okuma ayarlarını ve İngilizce sesini kontrol et. iPhone kullanıyorsan sessiz modu kapat.",
            );
          },
        });
      } catch {
        setSpeaking(false);
        setActiveParagraph(-1);
        setActiveWord(null);
        setSpeechError(
          "Cihazın seslendirmeyi başlatamadı. Metni okuyarak devam edebilirsin.",
        );
      }
    };
    speakNext(0);
  };
  const goPage = (next: number) => {
    void stop();
    setSelection(null);
    setTranslated([]);
    setPage(next);
    setFinished(false);
    onProgress(next, false);
    scroll.current?.scrollTo({ y: 0, animated: false });
  };
  const close = () => {
    void stop();
    onClose();
  };
  const chooseWord = (word: string, paragraph: number) => {
    void stop();
    setSelection({ word: normalizeStoryWord(word), paragraph });
  };
  const renderWords = (text: string, paragraph: number): ReactNode => {
    let wordIndex = -1;
    return text.split(/(\s+)/).map((part, tokenIndex) => {
      if (/\s/.test(part)) return part;
      wordIndex += 1;
      const word = normalizeStoryWord(part);
      const selected =
        selection?.word === word && selection.paragraph === paragraph;
      const spoken =
        activeWord?.paragraph === paragraph && activeWord.word === wordIndex;
      return (
        <Text
          key={tokenIndex}
          accessibilityRole="button"
          accessibilityLabel={`${word}, anlamını göster`}
          onPress={() => chooseWord(part, paragraph)}
          style={selected ? s.selectedWord : spoken ? s.spokenWord : s.word}
        >
          {part}
        </Text>
      );
    });
  };
  return (
    <Modal
      visible
      animationType="none"
      transparent
      hardwareAccelerated
      presentationStyle="overFullScreen"
      statusBarTranslucent
      navigationBarTranslucent={false}
      onRequestClose={() => (selection ? setSelection(null) : close())}
    >
      <SafeAreaView style={s.reader} edges={["top", "bottom", "left", "right"]}>
        <View style={s.readerHeader}>
          <View style={s.flex}>
            <Text style={s.kicker}>READ & LISTEN</Text>
            <Text style={s.headerTitle}>{story.title}</Text>
          </View>
          <Text style={s.pageCount}>
            {page + 1}/{story.pages.length}
          </Text>
        </View>
        <View
          accessibilityRole="progressbar"
          accessibilityValue={{
            min: 0,
            max: story.pages.length,
            now: finished ? story.pages.length : page + 1,
          }}
          style={s.progressTrack}
        >
          <View
            style={[
              s.progressFill,
              { width: `${((page + 1) / story.pages.length) * 100}%` },
            ]}
          />
        </View>
        <ScrollView
          ref={scroll}
          contentContainerStyle={s.readerScroll}
          showsVerticalScrollIndicator={false}
        >
          <View style={s.readerHero}>
            <View style={s.row}>
              <View style={s.flex}>
                <Text style={s.readerEnglish}>{story.englishTitle}</Text>
                <Text style={s.note}>
                  Sayfa {page + 1} · Kelimeye dokunarak keşfet
                </Text>
              </View>
            </View>
          </View>
          <View style={s.toolbar}>
            <Action
              icon={listeningOnly ? "eye-outline" : "eye-off-outline"}
              label={listeningOnly ? "Metni göster" : "Sadece dinle"}
              selected={listeningOnly}
              onPress={() => {
                setListeningOnly((v) => !v);
                setSelection(null);
              }}
            />
            {!listeningOnly && (
              <Action
                icon="language-outline"
                label={allTranslated ? "Çeviriyi gizle" : "Hepsini çevir"}
                selected={allTranslated}
                onPress={() =>
                  setTranslated(
                    allTranslated ? [] : paragraphs.map((_, i) => i),
                  )
                }
              />
            )}
          </View>
          {listeningOnly ? (
            <View style={s.listenCard}>
              <View style={s.listenOrb}>
                <Ionicons
                  accessible={false}
                  name="headset-outline"
                  size={46}
                  color={c.purple}
                />
              </View>
              <Text style={s.listenTitle}>Şimdi kulak verme zamanı</Text>
              <Text style={s.listenText}>
                Metin gizli. Dinle, zihninde canlandır.{`\n`}Hazır olduğunda
                metni açıp kontrol et.
              </Text>
              <Text accessibilityLiveRegion="polite" style={s.listeningStatus}>
                {speaking
                  ? `${activeParagraph + 1}. paragraf okunuyor…`
                  : "Başlamak için aşağıdan “Dinle”ye dokun."}
              </Text>
            </View>
          ) : (
            <>
              <Text style={s.hint}>
                Anlamını görmek için herhangi bir kelimeye dokun.
              </Text>
              <View style={s.bookPage}>
                {paragraphs.map((paragraph, index) => (
                  <View
                    key={`${page}-${index}`}
                    style={[
                      s.paragraphCard,
                      activeParagraph === index && s.activeParagraph,
                    ]}
                  >
                    <Text style={s.paragraph}>
                      {renderWords(paragraph.en, index)}
                    </Text>
                    {translated.includes(index) && (
                      <View style={s.translation}>
                        <Text style={s.translationLabel}>TÜRKÇESİ</Text>
                        <Text style={s.translationText}>{paragraph.tr}</Text>
                      </View>
                    )}
                    <View style={s.paragraphTools}>
                      <Action
                        icon="language-outline"
                        label={
                          translated.includes(index)
                            ? "Çeviriyi gizle"
                            : "Paragrafı çevir"
                        }
                        onPress={() =>
                          setTranslated((v) =>
                            v.includes(index)
                              ? v.filter((i) => i !== index)
                              : [...v, index],
                          )
                        }
                      />
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`${index + 1}. paragrafı dinle`}
                        onPress={() => void read(index)}
                        style={({ pressed }) => [
                          s.iconButton,
                          pressed && s.pressed,
                        ]}
                      >
                        <Ionicons
                          name="volume-medium-outline"
                          size={21}
                          color={c.blue}
                        />
                      </Pressable>
                    </View>
                  </View>
                ))}
              </View>
            </>
          )}
          {speechError ? (
            <Text accessibilityRole="alert" style={s.error}>
              {speechError}
            </Text>
          ) : null}
          {finished ? (
            <View style={s.completeCard}>
              <Ionicons
                accessible={false}
                name="checkmark-circle-outline"
                size={36}
                color={c.green}
              />
              <Text style={s.listenTitle}>Bir hikâye daha seninle!</Text>
              <Text style={s.listenText}>
                İstersen tekrar dinle veya başka bir hikâyeye geç.
              </Text>
              <Action
                icon="arrow-back"
                label="Hikâyelere dön"
                onPress={close}
              />
              <Action
                icon="refresh-outline"
                label="Baştan oku"
                onPress={() => goPage(0)}
              />
            </View>
          ) : (
            <View style={s.pageNavigation}>
              <Action
                icon="chevron-back"
                label="Önceki"
                disabled={page === 0}
                onPress={() => goPage(page - 1)}
              />
              <Action
                icon={
                  page === story.pages.length - 1
                    ? "checkmark-outline"
                    : "chevron-forward"
                }
                label={page === story.pages.length - 1 ? "Tamamla" : "Devam et"}
                primary
                onPress={() => {
                  if (page < story.pages.length - 1) goPage(page + 1);
                  else {
                    void stop();
                    setFinished(true);
                    onProgress(page, true);
                  }
                }}
              />
            </View>
          )}
        </ScrollView>
        <View style={s.player}>
          <View style={s.playerRow}>
            <View style={s.flex}>
              <Text style={s.playerTitle}>
                {speaking ? "Sesli okunuyor" : "Hikâyeye kulak ver"}
              </Text>
              <Text style={s.note}>Bu sayfa · Cihaz sesi</Text>
            </View>
            <Action
              icon={speaking ? "stop" : "play"}
              label={speaking ? "Durdur" : "Dinle"}
              primary
              onPress={() => {
                setSelection(null);
                if (speaking) void stop();
                else void read();
              }}
            />
          </View>
          <View style={s.speedRow}>
            <Text style={s.note}>Okuma hızı</Text>
            {[0.8, 1, 1.2].map((speed) => (
              <Pressable
                key={speed}
                accessibilityRole="button"
                accessibilityLabel={`Okuma hızı ${speed}`}
                accessibilityState={{ selected: rate === speed }}
                onPress={() => {
                  void stop();
                  setRate(speed);
                }}
                style={({ pressed }) => [
                  s.speed,
                  rate === speed && s.speedActive,
                  pressed && s.pressed,
                ]}
              >
                <Text style={[s.speedText, rate === speed && s.white]}>
                  {speed}×
                </Text>
              </Pressable>
            ))}
          </View>
        </View>
        {selection && (
          <View style={s.popoverLayer} pointerEvents="box-none">
            <View style={s.wordPopover}>
              <View style={s.row}>
                <View style={s.flex}>
                  <Text style={s.popoverWord}>{selection.word}</Text>
                  <Text style={s.popoverMeaning}>
                    {storyGlossary[selection.word] || "Anlamı henüz eklenmedi."}
                  </Text>
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Kelime kartını kapat"
                  style={s.iconButton}
                  onPress={() => setSelection(null)}
                >
                  <Ionicons name="close" size={24} color={c.ink} />
                </Pressable>
              </View>
              <Action
                icon="volume-medium-outline"
                label="Kelimeyi dinle"
                onPress={() => void read(selection.paragraph, selection.word)}
              />
            </View>
          </View>
        )}
      </SafeAreaView>
    </Modal>
  );
}

const s = StyleSheet.create({
  // Keep the transparent modal's window background black behind Android's
  // system navigation area while the story surface remains light.
  modalSurface: { flex: 1, backgroundColor: "#000000" },
  section: { marginTop: 8, gap: 14 },
  // The supplied PNG has large transparent gutters. Clip its central ribbon
  // in layout so neither those gutters nor the native image size create space.
  dividerFrame: {
    height: 36,
    marginHorizontal: -20,
    overflow: "hidden",
  },
  divider: {
    position: "absolute",
    width: "100%",
    height: 144,
    top: -54,
  },
  bookPage: { gap: 20 },
  spokenWord: { backgroundColor: c.mint, color: c.ink },
  popoverLayer: {
    position: "absolute",
    bottom: 164,
    left: 24,
    right: 24,
    alignItems: "center",
  },
  wordPopover: {
    width: "100%",
    maxWidth: 300,
    backgroundColor: c.paper,
    borderWidth: 1,
    borderColor: c.line,
    borderRadius: 18,
    padding: 16,
    gap: 12,
    elevation: 6,
    shadowColor: c.ink,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 12,
  },
  popoverWord: { color: c.ink, fontSize: 18, fontWeight: "800" },
  popoverMeaning: { color: c.blue, fontSize: 16, lineHeight: 24, marginTop: 4 },
  flex: { flex: 1, minWidth: 0 },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  headingRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  kicker: {
    color: c.blue,
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 1.2,
  },
  sectionTitle: { color: c.ink, fontSize: 26, fontWeight: "900", marginTop: 4 },
  badge: {
    backgroundColor: c.mint,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 10,
  },
  badgeText: {
    color: c.green,
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 1,
  },
  description: { color: c.muted, fontSize: 14, lineHeight: 21 },
  levelRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  level: {
    flexGrow: 1,
    flexBasis: 95,
    borderRadius: 16,
    backgroundColor: "#EDEFF5",
    padding: 12,
    gap: 6,
  },
  levelActive: {
    backgroundColor: c.mint,
    borderWidth: 1,
    borderColor: "#B6E3CA",
  },
  levelTitle: { color: c.ink, fontWeight: "900", fontSize: 13 },
  levelMuted: { color: c.muted, fontSize: 11, lineHeight: 16 },
  levelActiveText: { color: c.green, fontSize: 11, fontWeight: "700" },
  storyCard: {
    backgroundColor: c.paper,
    padding: 14,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: c.line,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  cover: {
    width: 70,
    minHeight: 102,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
  },
  coverLevel: { color: c.ink, fontSize: 12, fontWeight: "900" },
  storyTitle: { color: c.ink, fontSize: 17, fontWeight: "900" },
  englishTitle: { color: c.muted, fontSize: 12, marginTop: 3 },
  cardDescription: {
    color: c.muted,
    fontSize: 12,
    lineHeight: 18,
    marginTop: 7,
  },
  storyMeta: { color: c.blue, fontSize: 11, fontWeight: "800", marginTop: 9 },
  footnote: { flexDirection: "row", alignItems: "center", gap: 8 },
  note: { color: c.muted, fontSize: 12, lineHeight: 18, flexShrink: 1 },
  pressed: { opacity: 0.65 },
  disabled: { opacity: 0.4 },
  white: { color: c.paper },
  reader: { flex: 1, backgroundColor: c.bg },
  readerHeader: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  iconButton: {
    minWidth: 48,
    minHeight: 48,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: c.paper,
    borderRadius: 16,
  },
  headerTitle: { color: c.ink, fontSize: 18, fontWeight: "900", marginTop: 4 },
  pageCount: { color: c.muted, fontSize: 13, fontWeight: "800" },
  progressTrack: { height: 4, backgroundColor: c.line },
  progressFill: { height: 4, backgroundColor: c.blue },
  readerScroll: {
    padding: 20,
    gap: 20,
    width: "100%",
    maxWidth: 720,
    alignSelf: "center",
    paddingBottom: 32,
  },
  readerHero: { padding: 20, borderRadius: 24 },
  readerSymbol: {
    width: 56,
    height: 56,
    borderRadius: 18,
    backgroundColor: c.paper,
    alignItems: "center",
    justifyContent: "center",
  },
  readerEnglish: {
    color: c.ink,
    fontSize: 21,
    fontWeight: "900",
    marginBottom: 4,
  },
  toolbar: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  action: {
    minHeight: 48,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 14,
    backgroundColor: c.soft,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    flexShrink: 1,
  },
  primaryAction: { backgroundColor: c.blue },
  selectedAction: { borderWidth: 1, borderColor: c.blue },
  actionText: { color: c.blue, fontSize: 13, fontWeight: "800", flexShrink: 1 },
  hint: { color: c.muted, fontSize: 12, lineHeight: 18 },
  paragraphCard: {
    padding: 18,
    borderRadius: 22,
    backgroundColor: c.paper,
    borderWidth: 1,
    borderColor: c.line,
    gap: 18,
  },
  activeParagraph: { borderColor: c.blue, backgroundColor: "#F0F4FF" },
  paragraph: { fontSize: 19, lineHeight: 36, color: c.ink },
  word: {
    textDecorationLine: "underline",
    textDecorationStyle: "dotted",
    textDecorationColor: "#BAC5D9",
  },
  selectedWord: { backgroundColor: "#FFE4A3", color: c.ink },
  paragraphTools: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 8,
  },
  translation: {
    borderLeftWidth: 3,
    borderLeftColor: c.blue,
    paddingLeft: 12,
    gap: 6,
  },
  translationLabel: {
    color: c.blue,
    fontSize: 10,
    letterSpacing: 1,
    fontWeight: "800",
  },
  translationText: { color: c.muted, fontSize: 16, lineHeight: 26 },
  pageNavigation: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 12,
  },
  player: {
    borderTopWidth: 1,
    borderTopColor: c.line,
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 8,
    backgroundColor: c.paper,
    gap: 4,
  },
  playerRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  playerTitle: { color: c.ink, fontSize: 14, fontWeight: "800" },
  speedRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
    flexWrap: "wrap",
  },
  speed: {
    minWidth: 48,
    minHeight: 48,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 14,
  },
  speedActive: { backgroundColor: c.ink },
  speedText: { color: c.muted, fontSize: 13, fontWeight: "800" },
  listenCard: {
    alignItems: "center",
    paddingVertical: 28,
    paddingHorizontal: 12,
    gap: 16,
    borderRadius: 24,
    backgroundColor: c.paper,
  },
  listenOrb: {
    width: 104,
    height: 104,
    backgroundColor: "#EEEAFE",
    borderRadius: 52,
    alignItems: "center",
    justifyContent: "center",
  },
  listenTitle: {
    color: c.ink,
    fontSize: 20,
    fontWeight: "900",
    textAlign: "center",
  },
  listenText: {
    color: c.muted,
    fontSize: 15,
    lineHeight: 24,
    textAlign: "center",
  },
  listeningStatus: {
    color: c.blue,
    fontSize: 13,
    lineHeight: 20,
    textAlign: "center",
  },
  completeCard: {
    backgroundColor: c.mint,
    borderRadius: 24,
    padding: 24,
    alignItems: "center",
    gap: 16,
  },
  error: {
    color: "#A32C36",
    backgroundColor: "#FFF0F0",
    padding: 12,
    borderRadius: 12,
    fontSize: 13,
    lineHeight: 20,
  },
  overlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: "rgba(16,27,51,0.5)",
    justifyContent: "flex-end",
  },
  wordSheet: {
    maxHeight: "85%",
    backgroundColor: c.paper,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
  },
  wordSheetContent: { padding: 24, gap: 16 },
  sheetHandle: {
    width: 40,
    height: 4,
    backgroundColor: c.line,
    borderRadius: 2,
    alignSelf: "center",
  },
  definitionWord: {
    color: c.ink,
    fontSize: 30,
    fontWeight: "900",
    marginTop: 4,
  },
  definition: { color: c.blue, fontSize: 21, fontWeight: "700" },
  example: {
    color: c.muted,
    fontSize: 15,
    lineHeight: 24,
    backgroundColor: c.bg,
    padding: 14,
    borderRadius: 14,
  },
});
