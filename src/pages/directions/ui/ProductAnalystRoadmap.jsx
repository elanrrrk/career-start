import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import {
  ArrowRight,
  Clock,
  Layers,
  LoaderCircle,
  RefreshCw,
  X,
} from "lucide-react";
import { api } from "@/shared/api";
import { ROUTES } from "@/shared/config/routes";
import { useSessionStore } from "@/entities/session";
import { getRoadmapBySlug } from "../api/roadmap";
import s from "./ProductAnalystRoadmap.module.css";

const DIFFICULTY_LABELS = {
  EASY: "Easy",
  MEDIUM: "Medium",
  HARD: "Hard",
};

const FORMAT_LABELS = {
  STRUCTURED: "Структурированный",
  SEMI_OPEN: "Полуоткрытый",
  OPEN: "Открытый",
};

const LEVEL_COLOR_VARS = {
  intern: "var(--rm-intern)",
  junior: "var(--rm-junior)",
  middle: "var(--rm-middle)",
  senior: "var(--rm-senior)",
};

function getLevelColor(token) {
  return LEVEL_COLOR_VARS[token] || "var(--color-accent)";
}

function DepthPips({ depth, color }) {
  return (
    <span className={s.pips} style={{ "--pip-color": color }} aria-hidden="true">
      {[1, 2, 3].map((dot) => (
        <i key={dot} className={dot <= depth ? s.pipOn : s.pipOff} />
      ))}
    </span>
  );
}

export function ProductAnalystRoadmap({ slug = "product-analyst" }) {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const accessToken = useSessionStore((state) => state.accessToken);
  const catalogRef = useRef(null);

  const [roadmap, setRoadmap] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [startingId, setStartingId] = useState(null);
  const [actionError, setActionError] = useState("");

  const [selectedSkillId, setSelectedSkillId] = useState(() => {
    const fromQuery = searchParams.get("skill");
    if (fromQuery) return fromQuery;
    if (typeof window !== "undefined" && window.location.hash.length > 1) {
      return window.location.hash.slice(1);
    }
    return "metrics";
  });
  const [focusLevelId, setFocusLevelId] = useState(null);
  const [mobileLevelId, setMobileLevelId] = useState("INTERN");
  const [sheetOpen, setSheetOpen] = useState(false);

  const loadRoadmap = useCallback(() => {
    setLoading(true);
    setError("");
    return getRoadmapBySlug(slug)
      .then((data) => {
        setRoadmap(data);
        if (data?.levels?.length) {
          setMobileLevelId((prev) =>
            data.levels.some((l) => l.id === prev) ? prev : data.levels[0].id
          );
        }
        if (data?.skills?.length) {
          setSelectedSkillId((prev) =>
            prev && data.skills.some((sk) => sk.id === prev) ? prev : data.skills[0].id
          );
        }
      })
      .catch((err) => {
        setError(err.message || "Не удалось загрузить роадмап продуктового аналитика");
      })
      .finally(() => {
        setLoading(false);
      });
  }, [slug]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) loadRoadmap();
    });
    return () => {
      active = false;
    };
  }, [loadRoadmap]);

  useEffect(() => {
    if (!sheetOpen) return;
    const onKeyDown = (event) => {
      if (event.key === "Escape") {
        setSheetOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [sheetOpen]);

  const levels = useMemo(() => roadmap?.levels ?? [], [roadmap]);
  const groups = useMemo(() => roadmap?.groups ?? [], [roadmap]);
  const skills = useMemo(() => roadmap?.skills ?? [], [roadmap]);

  const levelsById = useMemo(() => {
    const map = {};
    for (const lvl of levels) {
      map[lvl.id] = lvl;
    }
    return map;
  }, [levels]);

  const groupedSkills = useMemo(() => {
    return groups.map((group) => ({
      ...group,
      items: skills.filter((sk) => sk.groupId === group.id),
    }));
  }, [groups, skills]);

  const activeSkill = useMemo(
    () => skills.find((sk) => sk.id === selectedSkillId) || skills[0] || null,
    [skills, selectedSkillId]
  );

  const catalogCases = useMemo(() => {
    const map = new Map();
    for (const sk of skills) {
      for (const c of sk.cases ?? []) {
        if (!map.has(c.id)) {
          map.set(c.id, {
            ...c,
            roadmapSkills: [],
          });
        }
        map.get(c.id).roadmapSkills.push({
          id: sk.id,
          name: sk.name,
        });
      }
    }
    const difficultyRank = { EASY: 1, MEDIUM: 2, HARD: 3 };
    return Array.from(map.values()).sort((a, b) => {
      const rankDiff = (difficultyRank[a.difficulty] || 99) - (difficultyRank[b.difficulty] || 99);
      if (rankDiff !== 0) return rankDiff;
      return (a.title || "").localeCompare(b.title || "", "ru");
    });
  }, [skills]);

  const handleSelectSkill = (skillId, levelId = null, openDrawer = false) => {
    setSelectedSkillId(skillId);
    setFocusLevelId(levelId);
    if (levelId) {
      setMobileLevelId(levelId);
    }
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set("skill", skillId);
        return next;
      },
      { replace: true }
    );
    if (openDrawer && typeof window !== "undefined" && window.innerWidth <= 1180) {
      setSheetOpen(true);
    }
  };

  const handleScrollToCatalog = () => {
    setSheetOpen(false);
    catalogRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const handleStartCase = async (caseId) => {
    if (!accessToken) {
      navigate(ROUTES.login);
      return;
    }
    setStartingId(caseId);
    setActionError("");
    try {
      const attempt = await api.post(`/cases/${caseId}/attempts`);
      navigate(ROUTES.attempt(attempt.id));
    } catch (err) {
      setActionError(err.message || "Не удалось открыть кейс");
    } finally {
      setStartingId(null);
    }
  };

  if (loading && !roadmap) {
    return (
      <div className={s.stateBox}>
        <LoaderCircle size={18} className={s.spin} />
        <span>Загружаем интерактивный роадмап продуктового аналитика...</span>
      </div>
    );
  }

  if (error) {
    return (
      <div className={s.errorBox} role="alert">
        <span>{error}</span>
        <button type="button" className={s.retryBtn} onClick={loadRoadmap}>
          <RefreshCw size={14} /> Повторить
        </button>
      </div>
    );
  }

  if (!roadmap) {
    return null;
  }

  return (
    <div className={s.root}>
      <section className={s.introCard}>
        <div className={s.introMain}>
          <h2>{roadmap.title}</h2>
          <p>{roadmap.description}</p>
        </div>

        <div className={s.legend} aria-label="Как читать глубину навыка">
          <span className={s.legendTitle}>Глубина навыка</span>
          <span className={s.legendItem}>
            <DepthPips depth={1} color="var(--rm-ink)" /> знать
          </span>
          <span className={s.legendItem}>
            <DepthPips depth={2} color="var(--rm-ink)" /> применять
          </span>
          <span className={s.legendItem}>
            <DepthPips depth={3} color="var(--rm-ink)" /> вести самостоятельно
          </span>
        </div>
      </section>

      {actionError && (
        <div className={s.errorBox} role="alert">
          <span>{actionError}</span>
        </div>
      )}

      <div className={s.workspace}>
        <div className={s.matrixSection}>
          <div className={s.mobileTabs} role="tablist" aria-label="Выбор уровня на мобильном экране">
            {levels.map((lvl) => {
              const color = getLevelColor(lvl.colorToken);
              const isSelected = lvl.id === mobileLevelId;
              return (
                <button
                  key={lvl.id}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  className={isSelected ? s.mobileTabActive : s.mobileTab}
                  style={{ "--lvl-color": color }}
                  onClick={() => setMobileLevelId(lvl.id)}
                >
                  <b>{lvl.name.replace("-аналитик", "")}</b>
                  <small>{lvl.timeRange}</small>
                </button>
              );
            })}
          </div>

          <div className={s.matrixCard}>
            <div className={s.matrix}>
              <div className={s.hdSkill}>Навык</div>
              {levels.map((lvl) => {
                const color = getLevelColor(lvl.colorToken);
                return (
                  <div
                    key={lvl.id}
                    className={s.stationHead}
                    style={{ "--lvl-color": color }}
                  >
                    <span className={s.stationOrder}>0{lvl.order}</span>
                    <span className={s.stationName}>{lvl.name}</span>
                    <span className={s.stationSub}>
                      {lvl.caseKindLabel} · {lvl.timeRange}
                    </span>
                  </div>
                );
              })}

              {groupedSkills.map((group) => (
                <div key={group.id} className={s.groupFragment}>
                  <div className={s.groupTitle}>{group.name}</div>
                  {group.items.map((sk) => {
                    const isRowActive = activeSkill?.id === sk.id;
                    return (
                      <div
                        key={sk.id}
                        className={isRowActive ? s.rowActive : s.row}
                      >
                        <button
                          type="button"
                          className={s.cellName}
                          aria-pressed={isRowActive}
                          onClick={() => handleSelectSkill(sk.id, null, true)}
                        >
                          <span className={s.skillTitleText}>{sk.name}</span>
                          <span className={s.caseCountPill}>
                            {sk.casesCount} {sk.casesCount === 1 ? "кейс" : "кейса/ов"}
                          </span>
                        </button>

                        {levels.map((lvl) => {
                          const cellData = (sk.levels ?? []).find(
                            (item) => item.levelId === lvl.id
                          );
                          const depth = cellData?.depth ?? 0;
                          const expectation = cellData?.expectation || "Пока не нужен на этом уровне.";
                          const depthLabel = cellData?.depthLabel || "Не нужен";
                          const color = getLevelColor(lvl.colorToken);
                          const isCellFocused = isRowActive && focusLevelId === lvl.id;
                          const isMobileVisible = lvl.id === mobileLevelId;

                          return (
                            <button
                              key={lvl.id}
                              type="button"
                              className={[
                                s.cellLevel,
                                depth === 0 && s.cellOff,
                                isCellFocused && s.cellFocused,
                                !isMobileVisible && s.cellMobileHidden,
                              ]
                                .filter(Boolean)
                                .join(" ")}
                              style={{ "--lvl-color": color }}
                              aria-label={`${sk.name}, ${lvl.name}: ${depthLabel}. ${expectation}`}
                              onClick={() => handleSelectSkill(sk.id, lvl.id, true)}
                            >
                              <span className={s.depthHead}>
                                <DepthPips depth={depth} color={color} />
                                <span className={s.depthWord}>{depthLabel}</span>
                              </span>
                              <span className={s.cellText}>{expectation}</span>
                            </button>
                          );
                        })}
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        </div>

        <div
          className={sheetOpen ? s.sheetBackdropOpen : s.sheetBackdrop}
          onClick={() => setSheetOpen(false)}
          aria-hidden={!sheetOpen}
        />

        <aside
          className={sheetOpen ? `${s.panel} ${s.panelOpen}` : s.panel}
          aria-live="polite"
          aria-label="Подробности выбранного навыка"
        >
          {activeSkill ? (
            <>
              <button
                type="button"
                className={s.closeSheetBtn}
                onClick={() => setSheetOpen(false)}
                aria-label="Закрыть панель навыка"
              >
                <X size={18} />
              </button>

              <span className={s.panelGroup}>
                {groups.find((g) => g.id === activeSkill.groupId)?.name || "Навык"}
              </span>
              <h3 className={s.panelTitle}>{activeSkill.name}</h3>
              <p className={s.panelSummary}>{activeSkill.summary}</p>

              <div className={s.panelActions}>
                <Link
                  to={`${ROUTES.cases}?skill=${encodeURIComponent(activeSkill.id)}`}
                  className={s.panelPrimaryBtn}
                >
                  Кейсы по навыку ({activeSkill.casesCount}) <ArrowRight size={14} />
                </Link>
                {activeSkill.casesCount > 0 && (
                  <button
                    type="button"
                    className={s.panelSecondaryBtn}
                    onClick={handleScrollToCatalog}
                  >
                    Показать ниже
                  </button>
                )}
              </div>

              <h4 className={s.panelSubHeading}>Что нужно на каждой стадии</h4>
              <div className={s.panelLevels}>
                {levels.map((lvl) => {
                  const lvlInfo = (activeSkill.levels ?? []).find(
                    (item) => item.levelId === lvl.id
                  );
                  const depth = lvlInfo?.depth ?? 0;
                  const color = getLevelColor(lvl.colorToken);
                  const isFocused = focusLevelId === lvl.id;
                  return (
                    <div
                      key={lvl.id}
                      className={[
                        s.panelLevelItem,
                        depth === 0 && s.panelLevelOff,
                        isFocused && s.panelLevelFocused,
                      ]
                        .filter(Boolean)
                        .join(" ")}
                      style={{ "--lvl-color": color }}
                    >
                      <div className={s.panelLevelHead}>
                        <span>{lvl.name}</span>
                        <DepthPips depth={depth} color={color} />
                        <span className={s.depthWord}>{lvlInfo?.depthLabel || "Не нужен"}</span>
                      </div>
                      <p>{lvlInfo?.expectation || "Пока не нужен на этом уровне."}</p>
                    </div>
                  );
                })}
              </div>

              <h4 className={s.panelSubHeading}>Где тренируется в кейсах</h4>
              <div className={s.panelCases}>
                {(activeSkill.cases ?? []).length === 0 ? (
                  <div className={s.gapCard}>
                    <span>Опубликованных кейсов с этим навыком пока нет.</span>
                  </div>
                ) : (
                  activeSkill.cases.map((c) => {
                    const diffColor =
                      c.difficulty === "EASY"
                        ? "var(--rm-intern)"
                        : c.difficulty === "MEDIUM"
                        ? "var(--rm-middle)"
                        : "var(--rm-senior)";
                    return (
                      <div
                        key={c.id}
                        className={s.miniCaseCard}
                        style={{ "--lvl-color": diffColor }}
                      >
                        <small>
                          {DIFFICULTY_LABELS[c.difficulty] || c.difficulty} ·{" "}
                          {c.estimatedTimeRange || `${c.timeLimitMinutes} мин`}
                        </small>
                        <b>{c.title}</b>
                        <div className={s.miniCaseTags}>
                          {(c.matchedSkills ?? []).slice(0, 3).map((term) => (
                            <span key={term}>{term}</span>
                          ))}
                        </div>
                        <button
                          type="button"
                          className={s.miniCaseBtn}
                          disabled={startingId === c.id}
                          onClick={() => handleStartCase(c.id)}
                        >
                          {startingId === c.id ? "Открываем..." : "Начать кейс"}
                          <ArrowRight size={13} />
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
            </>
          ) : (
            <p className={s.panelEmpty}>
              Выберите навык в матрице, чтобы увидеть требования по стадиям и кейсы для практики.
            </p>
          )}
        </aside>
      </div>

      <section ref={catalogRef} className={s.catalogSection} aria-labelledby="roadmap-cases-title">
        <div className={s.catalogHead}>
          <div>
            <h2 id="roadmap-cases-title">Кейсы, привязанные к роадмапу</h2>
            <p>
              Выберите любой навык в матрице выше или нажмите на тег на карточке, чтобы подсветить релевантные кейсы.
            </p>
          </div>
          {activeSkill && (
            <Link
              to={`${ROUTES.cases}?skill=${encodeURIComponent(activeSkill.id)}`}
              className={s.catalogFilterLink}
            >
              Открыть в каталоге: {activeSkill.name} <ArrowRight size={14} />
            </Link>
          )}
        </div>

        {catalogCases.length === 0 ? (
          <div className={s.stateBox}>
            Опубликованные кейсы для этого роадмапа пока не добавлены.
          </div>
        ) : (
          <div className={s.casesGrid}>
            {catalogCases.map((item) => {
              const isMatch = Boolean(
                activeSkill && item.roadmapSkills.some((sk) => sk.id === activeSkill.id)
              );
              const isDim = Boolean(activeSkill && !isMatch);
              const borderToken =
                item.difficulty === "EASY"
                  ? "var(--rm-intern)"
                  : item.difficulty === "MEDIUM"
                  ? "var(--rm-middle)"
                  : "var(--rm-senior)";

              return (
                <article
                  key={item.id}
                  className={[
                    s.caseCard,
                    isMatch && s.caseCardMatch,
                    isDim && s.caseCardDim,
                  ]
                    .filter(Boolean)
                    .join(" ")}
                  style={{ "--lvl-color": borderToken }}
                >
                  <div className={s.caseCardTop}>
                    <span className={s.caseCategory}>{item.category}</span>
                    <span className={s.caseDiff}>
                      {DIFFICULTY_LABELS[item.difficulty] || item.difficulty}
                    </span>
                  </div>

                  <h3>{item.title}</h3>

                  <div className={s.caseMeta}>
                    <span>
                      <Clock size={13} /> {item.estimatedTimeRange || `${item.timeLimitMinutes} мин`}
                    </span>
                    {item.answerFormat && (
                      <span>
                        <Layers size={13} /> {FORMAT_LABELS[item.answerFormat] || item.answerFormat}
                      </span>
                    )}
                  </div>

                  {isMatch && activeSkill && (
                    <div className={s.matchLabel}>
                      Тренирует: {activeSkill.name}
                    </div>
                  )}

                  <div className={s.caseTags}>
                    {item.roadmapSkills.map((sk) => (
                      <button
                        key={sk.id}
                        type="button"
                        className={activeSkill?.id === sk.id ? s.caseTagActive : s.caseTag}
                        onClick={() => handleSelectSkill(sk.id, null, false)}
                      >
                        {sk.name}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    className={s.caseStartBtn}
                    disabled={startingId === item.id}
                    onClick={() => handleStartCase(item.id)}
                  >
                    {startingId === item.id ? "Открываем..." : "Начать кейс"}
                    <ArrowRight size={14} />
                  </button>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}