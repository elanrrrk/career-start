import { useState } from "react";
import { Link, useParams } from "react-router";
import { ArrowRight, CheckCircle2, Clock, Compass, Layers } from "lucide-react";
import { ROUTES } from "@/shared/config/routes";
import { ProductAnalystRoadmap } from "./ProductAnalystRoadmap";
import s from "./DirectionsPage.module.css";

const ROADMAPS = [
  {
    slug: "product-analyst",
    title: "Продуктовый аналитик",
    summary:
      "Четыре стадии роста (Стажер, Джун, Мидл, Сеньор), 12 навыков включая Causal Inference и ML, и прямой переход к кейсам.",
    interactive: true,
    levels: [],
  },
  {
    slug: "financial-analyst",
    title: "Финансовый аналитик",
    summary:
      "Unit-экономика, финансовое моделирование, оценка рисков, оттока и окупаемости продуктовых инициатив.",
    levels: [
      {
        difficulty: "EASY",
        label: "Easy - Базовый уровень",
        time: "до 2 часов",
        format: "Структурированный ответ (вычисления)",
        skills: ["SQL", "Финансовые метрики (CAC, LTV, ARPU)", "Таблицы и визуализация"],
        topics: [
          "Расчет базовой unit-экономики",
          "Сверка выручки и маржинальности",
          "Формулирование финансовых гипотез",
        ],
      },
      {
        difficulty: "MEDIUM",
        label: "Medium - Уверенный уровень",
        time: "2-6 часов",
        format: "Полуоткрытая (вычисления + решения)",
        skills: ["P&L моделирование", "Основы статистики", "Сценарный анализ"],
        topics: [
          "Оценка эффекта тарифов через A/B",
          "Моделирование когортной окупаемости",
          "Чувствительность к churn",
        ],
      },
      {
        difficulty: "HARD",
        label: "Hard - Продвинутый уровень",
        time: "> 6 часов",
        format: "Открытый (высокая неопределенность)",
        skills: [
          "Глубокое продуктовое мышление",
          "ML",
          "Causal Inference (CI)",
          "Доверительные интервалы",
          "Статистика сложная",
        ],
        topics: [
          "ML-скоринг оттока и пороги таргетирования",
          "Оценка неопределенности через bootstrap/CI",
          "Инвестиционная стратегия удержания",
        ],
      },
    ],
  },
  {
    slug: "business-analyst",
    title: "Бизнес-аналитик",
    summary:
      "Оптимизация бизнес-процессов, сбор требований, экономическое обоснование изменений и работа со стейкхолдерами.",
    levels: [
      {
        difficulty: "EASY",
        label: "Easy - Базовый уровень",
        time: "до 2 часов",
        format: "Структурированный ответ",
        skills: ["SQL", "Декомпозиция процессов", "Формулирование гипотез"],
        topics: [
          "Картирование AS-IS процессов",
          "Поиск потерь в операционной воронке",
          "KPI бизнес-подразделения",
        ],
      },
      {
        difficulty: "MEDIUM",
        label: "Medium - Уверенный уровень",
        time: "2-6 часов",
        format: "Полуоткрытая",
        skills: ["Продуктовое мышление", "Основы статистики", "BPMN / User Stories"],
        topics: [
          "Проектирование TO-BE процесса",
          "Оценка бизнес-эффекта фичи",
          "Критерии приемки и метрики успеха",
        ],
      },
      {
        difficulty: "HARD",
        label: "Hard - Продвинутый уровень",
        time: "> 6 часов",
        format: "Открытый",
        skills: ["Стратегический анализ", "Сложная аналитика данных", "Управление рисками"],
        topics: [
          "Трансформация монетизации продукта",
          "Запуск нового направления с нуля",
          "Кросс-функциональная стратегия",
        ],
      },
    ],
  },
  {
    slug: "system-analyst",
    title: "Системный аналитик",
    summary:
      "Проектирование архитектуры API, моделей данных, интеграций и нефункциональных требований к сервисам.",
    levels: [
      {
        difficulty: "EASY",
        label: "Easy - Базовый уровень",
        time: "до 2 часов",
        format: "Структурированный ответ",
        skills: ["SQL", "REST API", "ERD-схемы"],
        topics: [
          "Проектирование базовых таблиц PostgreSQL",
          "Описание контрактов JSON",
          "Валидация входных данных",
        ],
      },
      {
        difficulty: "MEDIUM",
        label: "Medium - Уверенный уровень",
        time: "2-6 часов",
        format: "Полуоткрытая",
        skills: ["Sequence-диаграммы", "Безопасность (JWT, RBAC)", "Оптимизация запросов"],
        topics: [
          "Проектирование асинхронных потоков",
          "Идемпотентность и оптимистичные блокировки",
          "Обработка граничных случаев",
        ],
      },
      {
        difficulty: "HARD",
        label: "Hard - Продвинутый уровень",
        time: "> 6 часов",
        format: "Открытый",
        skills: ["HighLoad архитектура", "Event-Driven", "SCD Type 2 витрины данных"],
        topics: [
          "Масштабирование отказоустойчивых систем",
          "Проектирование аналитических хранилищ",
          "Аудит и SLA мониторинг",
        ],
      },
    ],
  },
];

export function DirectionsPage() {
  const { slug } = useParams();
  return <DirectionsPageContent key={slug || "all"} routeSlug={slug} />;
}

function DirectionsPageContent({ routeSlug }) {
  const initialSlug =
    routeSlug && ROADMAPS.some((r) => r.slug === routeSlug)
      ? routeSlug
      : ROADMAPS[0].slug;

  const [selectedSlug, setSelectedSlug] = useState(initialSlug);
  const [selectedTopic, setSelectedTopic] = useState(null);

  const activeRoadmap =
    ROADMAPS.find((r) => r.slug === selectedSlug) || ROADMAPS[0];

  return (
    <div className={s.page}>
      <div className={s.container}>
        <header className={s.header}>
          <div>
            <span className={s.kicker}>
              <Compass size={14} /> Роадмапы развития
            </span>
            <h1>Карьерные направления и навыки</h1>
            <p>
              Выберите специальность и кликните на любой уровень или навык, чтобы перейти к решению кейсов.
            </p>
          </div>
          <Link to={ROUTES.cases} className={s.allCasesBtn}>
            Ко всем кейсам <ArrowRight size={15} />
          </Link>
        </header>

        <div className={s.roadmapTabs} role="tablist" aria-label="Выбор специальности">
          {ROADMAPS.map((rm) => (
            <button
              key={rm.slug}
              type="button"
              role="tab"
              aria-selected={rm.slug === activeRoadmap.slug}
              className={rm.slug === activeRoadmap.slug ? s.tabActive : s.tab}
              onClick={() => {
                setSelectedSlug(rm.slug);
                setSelectedTopic(null);
              }}
            >
              {rm.title}
            </button>
          ))}
        </div>

        {activeRoadmap.interactive ? (
          <ProductAnalystRoadmap slug={activeRoadmap.slug} />
        ) : (
          <>
            <section className={s.summaryBox}>
              <h2>{activeRoadmap.title}</h2>
              <p>{activeRoadmap.summary}</p>
            </section>

            {selectedTopic && (
              <div className={s.topicBanner}>
                <div>
                  <b>Выбранный фокус: {selectedTopic.topic}</b>
                  <p>
                    Уровень: {selectedTopic.difficulty} ({selectedTopic.time}) - формат ответа:{" "}
                    {selectedTopic.format}
                  </p>
                </div>
                <div className={s.bannerActions}>
                  {selectedTopic.isSkill && (
                    <Link
                      to={`${ROUTES.cases}?skill=${encodeURIComponent(selectedTopic.topic)}`}
                      className={s.bannerLink}
                    >
                      Кейсы по навыку <ArrowRight size={14} />
                    </Link>
                  )}
                  <Link
                    to={`${ROUTES.cases}?difficulty=${selectedTopic.difficulty}`}
                    className={s.bannerSecondaryLink}
                  >
                    Кейсы {selectedTopic.difficulty} <ArrowRight size={14} />
                  </Link>
                </div>
              </div>
            )}

            <div className={s.levelsGrid}>
              {activeRoadmap.levels.map((lvl) => (
                <article key={lvl.difficulty} className={s.levelCard}>
                  <div className={s.levelHead}>
                    <span className={`${s.diffBadge} ${s[`diff_${lvl.difficulty}`]}`}>
                      {lvl.label}
                    </span>
                    <span className={s.timeTag}>
                      <Clock size={13} /> {lvl.time}
                    </span>
                  </div>

                  <p className={s.formatLine}>
                    <Layers size={14} /> Формат ответа: {lvl.format}
                  </p>

                  <div className={s.block}>
                    <h3>Необходимые навыки и инструменты</h3>
                    <div className={s.skills}>
                      {lvl.skills.map((skill) => (
                        <button
                          key={skill}
                          type="button"
                          className={s.skillChip}
                          onClick={() =>
                            setSelectedTopic({
                              topic: skill,
                              difficulty: lvl.difficulty,
                              time: lvl.time,
                              format: lvl.format,
                              isSkill: true,
                            })
                          }
                        >
                          {skill}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className={s.block}>
                    <h3>Темы и практические шаги</h3>
                    <ul className={s.topics}>
                      {lvl.topics.map((topic) => (
                        <li key={topic}>
                          <button
                            type="button"
                            className={s.topicBtn}
                            onClick={() =>
                              setSelectedTopic({
                                topic,
                                difficulty: lvl.difficulty,
                                time: lvl.time,
                                format: lvl.format,
                                isSkill: false,
                              })
                            }
                          >
                            <CheckCircle2 size={14} /> {topic}
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <Link
                    to={`${ROUTES.cases}?difficulty=${lvl.difficulty}`}
                    className={s.levelAction}
                  >
                    Решать кейсы уровня {lvl.difficulty} <ArrowRight size={14} />
                  </Link>
                </article>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}