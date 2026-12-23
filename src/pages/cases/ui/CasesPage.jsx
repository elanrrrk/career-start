import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import {
  ArrowRight,
  Clock,
  FileText,
  FolderKanban,
  Layers,
  LoaderCircle,
  Search,
  X,
} from "lucide-react";
import { api } from "@/shared/api";
import { ROUTES } from "@/shared/config/routes";
import { useSessionStore } from "@/entities/session";
import s from "./CasesPage.module.css";

const DIFFICULTIES = [
  { value: "ALL", label: "Любая сложность" },
  { value: "EASY", label: "Easy (до 2 ч)" },
  { value: "MEDIUM", label: "Medium (2-6 ч)" },
  { value: "HARD", label: "Hard (> 6 ч)" },
];

const ANSWER_FORMATS = [
  { value: "ALL", label: "Любой формат ответа" },
  { value: "STRUCTURED", label: "Структурированный (вычисления)" },
  { value: "SEMI_OPEN", label: "Полуоткрытый" },
  { value: "OPEN", label: "Открытый" },
];

const FORMAT_LABELS = {
  STRUCTURED: "Структурированный",
  SEMI_OPEN: "Полуоткрытый",
  OPEN: "Открытый",
};

export function CasesPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const user = useSessionStore((state) => state.user);
  const accessToken = useSessionStore((state) => state.accessToken);

  const selectedSkill = (searchParams.get("skill") || "").trim();

  const [cases, setCases] = useState([]);
  const [categories, setCategories] = useState([]);
  const [skillLabels, setSkillLabels] = useState({});
  const [attemptsByCase, setAttemptsByCase] = useState({});
  const [search, setSearch] = useState(() => searchParams.get("q") || "");
  const [selectedCategory, setSelectedCategory] = useState("ALL");
  const [selectedDifficulty, setSelectedDifficulty] = useState(
    () => searchParams.get("difficulty") || "ALL"
  );
  const [selectedFormat, setSelectedFormat] = useState("ALL");
  const [loading, setLoading] = useState(true);
  const [startingId, setStartingId] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (!active) return;
      api
        .get("/roadmaps/product-analyst")
        .then((rm) => {
          if (!active || !Array.isArray(rm?.skills)) return;
          const labels = {};
          for (const sk of rm.skills) {
            labels[sk.id] = sk.name;
          }
          setSkillLabels(labels);
        })
        .catch(() => {});
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;

    Promise.resolve().then(() => {
      if (!active) return;
      setLoading(true);
      setError("");

      const params = new URLSearchParams({ page: "1", limit: "50" });
      if (search.trim()) params.set("q", search.trim());
      if (selectedDifficulty !== "ALL") params.set("difficulty", selectedDifficulty);
      if (selectedFormat !== "ALL") params.set("answerFormat", selectedFormat);
      if (selectedSkill) params.set("skill", selectedSkill);

      const requests = [
        api.get(`/cases?${params.toString()}`),
        api.get("/references/categories").catch(() => []),
        accessToken
          ? api.get("/attempts?page=1&limit=100").catch(() => ({ items: [] }))
          : Promise.resolve({ items: [] }),
      ];

      Promise.all(requests)
        .then(([casesPage, cats, attemptsPage]) => {
          if (!active) return;
          const loadedCases = casesPage?.items ?? [];
          setCases(loadedCases);
          const mergedCats = Array.from(
            new Set([
              ...(Array.isArray(cats) ? cats : []),
              ...loadedCases.map((c) => c.category).filter(Boolean),
            ])
          );
          setCategories(mergedCats);

          const map = {};
          for (const attempt of attemptsPage?.items ?? []) {
            if (!map[attempt.caseId]) {
              map[attempt.caseId] = attempt;
            }
          }
          setAttemptsByCase(map);
        })
        .catch((err) => {
          if (active) setError(err.message || "Не удалось загрузить каталог кейсов");
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    });

    return () => {
      active = false;
    };
  }, [search, selectedDifficulty, selectedFormat, selectedSkill, accessToken]);

  const filteredCases = useMemo(() => {
    if (selectedCategory === "ALL") return cases;
    return cases.filter((c) => c.category === selectedCategory);
  }, [cases, selectedCategory]);

  const updateSkillFilter = (nextSkill) => {
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (nextSkill) {
          next.set("skill", nextSkill);
        } else {
          next.delete("skill");
        }
        return next;
      },
      { replace: true }
    );
  };

  const handleStartCase = async (caseId) => {
    if (!accessToken) {
      navigate(ROUTES.login);
      return;
    }
    setStartingId(caseId);
    setError("");
    try {
      const attempt = await api.post(`/cases/${caseId}/attempts`);
      navigate(ROUTES.attempt(attempt.id));
    } catch (err) {
      setError(err.message || "Не удалось открыть кейс");
    } finally {
      setStartingId(null);
    }
  };

  const activeSkillLabel = skillLabels[selectedSkill] || selectedSkill;

  return (
    <div className={s.page}>
      <div className={s.container}>
        <header className={s.header}>
          <div>
            <h1>Каталог кейсов</h1>
            <p>
              Выберите кейс по уровню сложности, навыку или формату ответа, изучите материалы и прикрепите решение.
            </p>
          </div>
          <div className={s.headerLinks}>
            <Link to={ROUTES.directions} className={s.backLink}>
              Роадмапы
            </Link>
            {accessToken && (
              <Link to={ROUTES.profile} className={s.backLink}>
                В личный кабинет
              </Link>
            )}
          </div>
        </header>

        <div className={s.controls}>
          <div className={s.filterRow}>
            <label className={s.searchBox}>
              <Search size={16} />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Поиск по названию или категории..."
                aria-label="Поиск кейсов"
              />
            </label>

            <select
              className={s.selectBox}
              value={selectedDifficulty}
              onChange={(e) => setSelectedDifficulty(e.target.value)}
              aria-label="Фильтр по сложности"
            >
              {DIFFICULTIES.map((d) => (
                <option key={d.value} value={d.value}>
                  {d.label}
                </option>
              ))}
            </select>

            <select
              className={s.selectBox}
              value={selectedFormat}
              onChange={(e) => setSelectedFormat(e.target.value)}
              aria-label="Фильтр по формату ответа"
            >
              {ANSWER_FORMATS.map((f) => (
                <option key={f.value} value={f.value}>
                  {f.label}
                </option>
              ))}
            </select>
          </div>

          {selectedSkill && (
            <div className={s.activeSkillBar}>
              <span>
                Фильтр по навыку: <b>{activeSkillLabel}</b>
              </span>
              <div className={s.activeSkillActions}>
                <Link
                  to={`${ROUTES.directions}?skill=${encodeURIComponent(selectedSkill)}`}
                  className={s.skillRoadmapLink}
                >
                  К навыку в роадмапе
                </Link>
                <button
                  type="button"
                  className={s.clearSkillBtn}
                  onClick={() => updateSkillFilter("")}
                  aria-label="Сбросить фильтр по навыку"
                >
                  <X size={13} /> Сбросить
                </button>
              </div>
            </div>
          )}

          <div className={s.categories}>
            <button
              type="button"
              className={selectedCategory === "ALL" ? s.catActive : s.catBtn}
              onClick={() => setSelectedCategory("ALL")}
            >
              Все направления
            </button>
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                className={selectedCategory === cat ? s.catActive : s.catBtn}
                onClick={() => setSelectedCategory(cat)}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        {error && (
          <div className={s.error} role="alert">
            {error}
          </div>
        )}

        {loading ? (
          <div className={s.loading}>
            <LoaderCircle size={18} className={s.spin} /> Загружаем кейсы...
          </div>
        ) : filteredCases.length === 0 ? (
          <div className={s.empty}>Кейсы по выбранным фильтрам не найдены.</div>
        ) : (
          <div className={s.grid}>
            {filteredCases.map((item) => {
              const existingAttempt = attemptsByCase[item.id];
              const isAuthor = user?.id && item.authorId === user.id;
              const skills = item.requiredSkills?.length
                ? item.requiredSkills
                : item.tags ?? [];
              return (
                <article key={item.id} className={s.card}>
                  <div className={s.cardTop}>
                    <span className={s.category}>{item.category}</span>
                    <div className={s.badgesRight}>
                      {item.difficulty && (
                        <span className={`${s.diffBadge} ${s[`diff_${item.difficulty}`]}`}>
                          {item.difficulty}
                        </span>
                      )}
                      {!item.isPublished && <span className={s.draft}>Черновик</span>}
                    </div>
                  </div>
                  <h2>{item.title}</h2>
                  <p className={s.desc}>{item.description}</p>

                  <div className={s.specs}>
                    <span>
                      <Clock size={13} />{" "}
                      {item.estimatedTimeRange || `${item.timeLimitMinutes} мин`}
                    </span>
                    {item.answerFormat && (
                      <span>
                        <Layers size={13} />{" "}
                        {FORMAT_LABELS[item.answerFormat] || item.answerFormat}
                      </span>
                    )}
                    {item.materials?.length > 0 && (
                      <span>
                        <FileText size={13} /> Материалов: {item.materials.length}
                      </span>
                    )}
                  </div>

                  {skills.length > 0 && (
                    <div className={s.tags}>
                      {skills.map((skill) => (
                        <button
                          key={skill}
                          type="button"
                          className={s.skillTagBtn}
                          onClick={() => updateSkillFilter(skill)}
                        >
                          {skill}
                        </button>
                      ))}
                    </div>
                  )}

                  <div className={s.cardFooter}>
                    <span className={s.time}>Лимит: {item.timeLimitMinutes} мин</span>

                    {isAuthor ? (
                      <span className={s.authorNote}>Ваш кейс</span>
                    ) : existingAttempt ? (
                      <Link to={ROUTES.attempt(existingAttempt.id)} className={s.continueBtn}>
                        <FolderKanban size={14} />
                        {existingAttempt.status === "COMPLETED"
                          ? "Смотреть решение"
                          : "Продолжить"}
                      </Link>
                    ) : (
                      <button
                        type="button"
                        className={s.startBtn}
                        onClick={() => handleStartCase(item.id)}
                        disabled={startingId === item.id || !item.isPublished}
                      >
                        {startingId === item.id ? "Открываем..." : "Начать кейс"}
                        <ArrowRight size={14} />
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}