import { useEffect, useMemo, useState } from "react";
import { Link, Navigate } from "react-router";
import {
  Activity,
  ArrowUpRight,
  Award,
  BriefcaseBusiness,
  Check,
  ChevronDown,
  Download,
  FileText,
  Flame,
  FolderKanban,
  GraduationCap,
  LoaderCircle,
  LogOut,
  MessageSquare,
  Pencil,
  Plus,
  ShieldCheck,
  Sparkles,
  UserRound,
  Wrench,
  X,
} from "lucide-react";
import { useSessionStore } from "@/entities/session";
import { ROUTES } from "@/shared/config/routes";
import { getMyAttempts, getMyProfile, getMyStats, logoutUser, updateMyProfile } from "../api/profile";
import s from "./ProfilePage.module.css";

const initialDetails = {
  education: [],
  experience: [],
  projects: [],
  skills: ["React", "Java", "PostgreSQL", "SQL", "Git", "REST API"],
  languages: ["Русский - C2", "English - B2"],
};

const sections = [
  {
    key: "education",
    title: "Образование",
    addLabel: "Добавить место учебы",
    emptyText: "Пока не указано. Добавьте вуз, колледж или курсы.",
    modalAddTitle: "Добавить образование",
    modalEditTitle: "Редактировать образование",
    icon: GraduationCap,
  },
  {
    key: "experience",
    title: "Опыт работы",
    addLabel: "Добавить опыт работы",
    emptyText: "Пока не указано. Добавьте стажировку, практику или работу.",
    modalAddTitle: "Добавить опыт работы",
    modalEditTitle: "Редактировать опыт работы",
    icon: BriefcaseBusiness,
  },
  {
    key: "projects",
    title: "Проекты",
    addLabel: "Добавить проект",
    emptyText: "Пока не указано. Добавьте учебный или пет-проект.",
    modalAddTitle: "Добавить проект",
    modalEditTitle: "Редактировать проект",
    icon: Wrench,
  },
];

const STATUS_META = {
  OPENED: { label: "Кейс открыт", tone: "neutral" },
  SOLUTION_ATTACHED: { label: "Черновик сохранен", tone: "neutral" },
  PENDING_AI_REVIEW: { label: "Ожидает ИИ-разбор", tone: "warn" },
  AI_REVIEWED: { label: "ИИ-разбор готов", tone: "info" },
  PENDING_EXPERT_REVIEW: { label: "На проверке у эксперта", tone: "warn" },
  EXPERT_REVIEW_RECEIVED: { label: "Разбор эксперта получен", tone: "success" },
  QUESTION_ASKED: { label: "Вопрос отправлен", tone: "warn" },
  FOLLOW_UP_QUESTION_ASKED: { label: "Уточнение отправлено", tone: "warn" },
  EXPERT_ANSWER_RECEIVED: { label: "Новый ответ эксперта", tone: "success" },
  COMPLETED: { label: "Завершен", tone: "done" },
};

const TICKET_STATUS_LABELS = {
  QUEUED: "В очереди на проверку",
  IN_PROGRESS: "Проверяется экспертом",
  REVIEW_SENT: "Эксперт отправил разбор",
  QUESTION_RECEIVED: "Вопрос у эксперта",
  FOLLOW_UP_QUESTION_RECEIVED: "Уточнение у эксперта",
  ANSWER_SENT: "Получен ответ эксперта",
  FOLLOW_UP_ANSWER_SENT: "Получен новый ответ",
  COMPLETED: "Диалог завершен",
};

function getStorageKey(userId) {
  return `career-start.profile-details.v2.${userId || "guest"}`;
}

function readDetails(userId) {
  try {
    const saved = JSON.parse(localStorage.getItem(getStorageKey(userId)) || "null");
    return saved ? { ...initialDetails, ...saved } : initialDetails;
  } catch {
    return initialDetails;
  }
}

function formatDate(value) {
  if (!value) return "-";
  return new Intl.DateTimeFormat("ru-RU", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date(value));
}

function formatShortDay(value) {
  if (!value) return "";
  return new Intl.DateTimeFormat("ru-RU", {
    day: "2-digit",
    month: "2-digit",
  }).format(new Date(value));
}

export function ProfilePage() {
  const user = useSessionStore((state) => state.user);
  const accessToken = useSessionStore((state) => state.accessToken);
  const isInitialized = useSessionStore((state) => state.isInitialized);
  const updateUser = useSessionStore((state) => state.updateUser);
  const clearSession = useSessionStore((state) => state.clearSession);

  const [profile, setProfile] = useState(user);
  const [stats, setStats] = useState(null);
  const [attempts, setAttempts] = useState([]);
  const [historyFilter, setHistoryFilter] = useState("all");
  const [details, setDetails] = useState(() => readDetails(user?.id));
  const [loading, setLoading] = useState(true);
  const [savingIdentity, setSavingIdentity] = useState(false);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState(null);
  const [draft, setDraft] = useState({});
  const [expanded, setExpanded] = useState({});
  const [notice, setNotice] = useState("");
  const [resumeName, setResumeName] = useState("");

  const currentProfile = profile ?? user;

  useEffect(() => {
    if (!accessToken) return;
    let active = true;

    Promise.resolve().then(() => {
      if (!active) return;
      setLoading(true);
      setError("");

      Promise.allSettled([getMyProfile(), getMyStats(), getMyAttempts(1, 50)])
        .then(([meRes, statsRes, attemptsRes]) => {
          if (!active) return;
          const errors = [];

          if (meRes.status === "fulfilled") {
            const prevUid = useSessionStore.getState().user?.id;
            setProfile(meRes.value);
            updateUser(meRes.value);
            if (meRes.value?.id && meRes.value.id !== prevUid) {
              setDetails(readDetails(meRes.value.id));
            }
          } else {
            errors.push(`Профиль (/me): ${meRes.reason?.message || "ошибка"}`);
          }

          if (statsRes.status === "fulfilled") {
            setStats(statsRes.value);
          } else {
            errors.push(`Статистика (/me/stats): ${statsRes.reason?.message || "ошибка"}`);
          }

          if (attemptsRes.status === "fulfilled") {
            setAttempts(attemptsRes.value?.items ?? []);
          } else {
            errors.push(`Попытки (/attempts): ${attemptsRes.reason?.message || "ошибка"}`);
          }

          if (errors.length > 0) {
            setError(errors.join(" | "));
          }
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    });

    return () => {
      active = false;
    };
  }, [accessToken, updateUser]);

  useEffect(() => {
    const uid = currentProfile?.id;
    if (!uid) return;
    localStorage.setItem(getStorageKey(uid), JSON.stringify(details));
  }, [details, currentProfile?.id]);

  const activeAttempts = useMemo(
    () => attempts.filter((item) => item.status !== "COMPLETED"),
    [attempts]
  );

  const completedAttempts = useMemo(
    () => attempts.filter((item) => item.status === "COMPLETED"),
    [attempts]
  );

  const filteredHistory = useMemo(() => {
    if (historyFilter === "active") return activeAttempts;
    if (historyFilter === "completed") return completedAttempts;
    return attempts;
  }, [attempts, activeAttempts, completedAttempts, historyFilter]);

  const maxDailyActions = useMemo(() => {
    const days = stats?.recentActivity ?? [];
    return Math.max(1, ...days.map((d) => d.actionsCount || 0));
  }, [stats]);

  const fullName = [currentProfile?.firstName, currentProfile?.lastName].filter(Boolean).join(" ").trim();
  const displayName = fullName || currentProfile?.email?.split("@")[0] || "Ваш профиль";
  const headline = currentProfile?.headline || "Начинающий специалист";
  const role = currentProfile?.role || "CLIENT";

  const showNotice = (text) => {
    setNotice(text);
    window.setTimeout(() => setNotice(""), 3200);
  };

  const openEditor = (section, item = null) => {
    setEditing({ section, id: item?.id ?? null });
    if (section === "identity") {
      setDraft({
        firstName: currentProfile?.firstName ?? "",
        lastName: currentProfile?.lastName ?? "",
        headline: currentProfile?.headline ?? "Начинающий специалист",
      });
    } else if (section === "skills" || section === "languages") {
      setDraft({ value: details[section].join(", ") });
    } else {
      setDraft(item ? { ...item } : { title: "", subtitle: "", period: "" });
    }
  };

  const saveIdentity = async () => {
    setSavingIdentity(true);
    setError("");
    try {
      const updated = await updateMyProfile({
        firstName: draft.firstName ?? "",
        lastName: draft.lastName ?? "",
        headline: draft.headline ?? "",
      });
      setProfile(updated);
      updateUser(updated);
      setEditing(null);
      showNotice("Данные профиля сохранены на сервере");
    } catch (err) {
      setError(err.message || "Не удалось обновить профиль");
    } finally {
      setSavingIdentity(false);
    }
  };

  const saveSection = () => {
    const { section, id } = editing;
    if (!draft.title?.trim()) return;
    setDetails((current) => ({
      ...current,
      [section]: id
        ? current[section].map((item) => (item.id === id ? { ...draft } : item))
        : [...current[section], { ...draft, id: crypto.randomUUID() }],
    }));
    setEditing(null);
    showNotice("Запись резюме сохранена");
  };

  const removeItem = (section, id) => {
    setDetails((current) => ({
      ...current,
      [section]: current[section].filter((item) => item.id !== id),
    }));
  };

  const handleLogout = async () => {
    try {
      await logoutUser();
    } catch {
      // Игнорируем ошибку сети при выходе
    } finally {
      clearSession();
      window.location.assign(ROUTES.login);
    }
  };

  const downloadPdf = () => window.print();

  const editingSectionMeta = sections.find((sec) => sec.key === editing?.section);
  const modalTitle =
    editing?.section === "identity"
      ? "Редактировать профиль"
      : editing?.section === "skills"
      ? "Редактировать навыки"
      : editing?.section === "languages"
      ? "Редактировать языки"
      : editing?.id
      ? editingSectionMeta?.modalEditTitle || "Редактировать запись"
      : editingSectionMeta?.modalAddTitle || "Добавить запись";

  if (!isInitialized) {
    return (
      <div className={s.page}>
        <div className={s.loading}>
          <LoaderCircle className={s.spin} size={20} /> Восстанавливаем сессию...
        </div>
      </div>
    );
  }

  if (!accessToken) return <Navigate to={ROUTES.login} replace />;

  return (
    <div className={s.page}>
      <div className={s.shell}>
        <aside className={s.sidebar}>
          <div className={s.identity}>
            <div className={s.avatarWrap}>
              <div className={s.avatar}>
                <UserRound size={52} strokeWidth={1.3} />
              </div>
              <button
                className={s.avatarEdit}
                aria-label="Редактировать профиль"
                onClick={() => openEditor("identity")}
              >
                <Pencil size={13} />
              </button>
            </div>
            <h1>{displayName}</h1>
            <p className={s.role}>{headline}</p>
            <div className={s.userMeta}>
              <span>{role}</span>
              <span className={s.active}>
                <i /> Активен
              </span>
            </div>
          </div>

          <div className={s.stats}>
            <div>
              <strong>{stats?.completedCount ?? completedAttempts.length}</strong>
              <span>Решено</span>
            </div>
            <div>
              <strong>{stats?.averageScore != null ? `${stats.averageScore}%` : "-"}</strong>
              <span>Ср. балл</span>
            </div>
            <div>
              <strong>{stats?.currentStreakDays ?? 0} дн.</strong>
              <span>Серия</span>
            </div>
          </div>

          <section className={s.tariff}>
            <p className={s.sideLabel}>НАВИГАЦИЯ И ПРОВЕРКА</p>
            <div className={s.quickLinks}>
              <Link to={ROUTES.cases} className={s.navActionPrimary}>
                <FolderKanban size={15} /> Каталог кейсов
              </Link>
              {(role === "EXPERT" || role === "ADMIN") && (
                <Link to={ROUTES.expert} className={s.navAction}>
                  <MessageSquare size={15} /> Кабинет эксперта
                </Link>
              )}
              {role === "ADMIN" && (
                <Link to={ROUTES.admin} className={s.navAction}>
                  <ShieldCheck size={15} /> Панель администратора
                </Link>
              )}
            </div>
          </section>

          <section className={s.sideSection}>
            <div className={s.sideHeading}>
              <span>Навыки</span>
              <button onClick={() => openEditor("skills")} aria-label="Редактировать навыки">
                <Pencil size={13} />
              </button>
            </div>
            <div className={s.tags}>
              {details.skills.map((skill, i) => (
                <span key={skill} className={i % 3 === 1 ? s.greenTag : i % 4 === 3 ? s.redTag : ""}>
                  {skill}
                </span>
              ))}
            </div>
          </section>

          <section className={s.sideSection}>
            <div className={s.sideHeading}>
              <span>Языки</span>
              <button onClick={() => openEditor("languages")} aria-label="Редактировать языки">
                <Pencil size={13} />
              </button>
            </div>
            <div className={s.tags}>
              {details.languages.map((language) => (
                <span key={language}>{language}</span>
              ))}
            </div>
          </section>

          <button className={s.logout} onClick={handleLogout}>
            <LogOut size={15} /> Выйти из аккаунта
          </button>
        </aside>

        <main className={s.content}>
          <div className={s.mobileHeading}>
            <span>Личный кабинет</span>
            <button onClick={handleLogout}>
              <LogOut size={16} /> Выйти
            </button>
          </div>

          {error && (
            <div className={s.error} role="alert">
              {error}
            </div>
          )}
          {notice && (
            <div className={s.notice} role="status">
              <Check size={15} />
              {notice}
            </div>
          )}
          {loading && (
            <div className={s.loading}>
              <LoaderCircle className={s.spin} size={20} /> Загружаем профиль, статистику и кейсы...
            </div>
          )}

          <section className={s.analyticsPanel}>
            <div className={s.panelHeader}>
              <div className={s.panelTitle}>
                <Flame size={18} />
                <h2>Статистика и аналитика активности</h2>
              </div>
              <Link to={ROUTES.cases} className={s.inlineLink}>
                Выбрать новый кейс <ArrowUpRight size={14} />
              </Link>
            </div>

            <div className={s.kpiGrid}>
              <div className={s.kpiCard}>
                <span className={s.kpiLabel}>Текущая серия</span>
                <strong className={s.kpiValue}>{stats?.currentStreakDays ?? 0} дн.</strong>
                <small>
                  Рекорд: {stats?.longestStreakDays ?? 0} дн. · Всего дней: {stats?.totalActiveDays ?? 0}
                </small>
              </div>
              <div className={s.kpiCard}>
                <span className={s.kpiLabel}>Прохождение кейсов</span>
                <strong className={s.kpiValue}>
                  {stats?.completedCount ?? 0} / {stats?.totalAttempts ?? 0}
                </strong>
                <small>
                  Завершено: {stats?.completionRate ?? 0}% · В работе: {stats?.activeAttemptsCount ?? 0}
                </small>
              </div>
              <div className={s.kpiCard}>
                <span className={s.kpiLabel}>Результативность</span>
                <strong className={s.kpiValue}>
                  {stats?.averageScore != null ? `${stats.averageScore}%` : "-"}
                </strong>
                <small>Лучший балл: {stats?.bestScore != null ? `${stats.bestScore}%` : "-"}</small>
              </div>
              <div className={s.kpiCard}>
                <span className={s.kpiLabel}>Работа с экспертами</span>
                <strong className={s.kpiValue}>{stats?.expertReviewsCount ?? 0} разб.</strong>
                <small>Задано вопросов: {stats?.questionsAskedCount ?? 0}</small>
              </div>
            </div>

            {stats?.recentActivity?.length > 0 && (
              <div className={s.activityChartWrap}>
                <div className={s.subPanelTitle}>
                  <span>Активность за последние 14 дней</span>
                  <small>Последний визит: {formatDate(stats.lastActiveDate)}</small>
                </div>
                <div className={s.activityBars}>
                  {stats.recentActivity.map((day) => {
                    const heightPercent =
                      day.actionsCount > 0 ? Math.max(22, Math.round((day.actionsCount / maxDailyActions) * 100)) : 8;
                    return (
                      <div
                        key={day.date}
                        className={s.barCol}
                        title={`${formatDate(day.date)}: действий ${day.actionsCount}, открыто кейсов ${day.casesOpened}, сдано ${day.solutionsSubmitted}`}
                      >
                        <div className={s.barTrack}>
                          <div
                            className={`${s.barFill} ${day.actionsCount > 0 ? s.barActive : ""}`}
                            style={{ height: `${heightPercent}%` }}
                          />
                        </div>
                        <span className={s.barDate}>{formatShortDay(day.date)}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {stats?.categoryStats?.length > 0 && (
              <div className={s.categoryGrid}>
                {stats.categoryStats.map((cat) => (
                  <div key={cat.category} className={s.categoryChip}>
                    <div className={s.categoryTop}>
                      <Award size={14} />
                      <b>{cat.category}</b>
                    </div>
                    <span>
                      Решено {cat.completedAttempts} из {cat.totalAttempts}
                      {cat.averageScore != null ? ` · ср. ${cat.averageScore}%` : ""}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className={s.activity}>
            <div className={s.activityHead}>
              <div>
                <FolderKanban size={18} />
                <h2>Текущие кейсы в работе ({activeAttempts.length})</h2>
              </div>
              <Link to={ROUTES.cases} className={s.inlineLink}>
                Все кейсы <ArrowUpRight size={14} />
              </Link>
            </div>

            {activeAttempts.length === 0 ? (
              <div className={s.emptyActivity}>
                У вас пока нет активных кейсов.{" "}
                <Link to={ROUTES.cases}>
                  Выбрать и начать кейс <ArrowUpRight size={14} />
                </Link>
              </div>
            ) : (
              <div className={s.attemptCards}>
                {activeAttempts.map((attempt) => {
                  const statusInfo = STATUS_META[attempt.status] ?? { label: attempt.status, tone: "neutral" };
                  return (
                    <article key={attempt.id} className={s.attemptCard}>
                      <div className={s.attemptMain}>
                        <div className={s.attemptTitleRow}>
                          <Link to={ROUTES.attempt(attempt.id)} className={s.attemptTitle}>
                            {attempt.caseTitle || `Кейс #${String(attempt.caseId).slice(0, 8)}`}
                          </Link>
                          <span className={`${s.badge} ${s[`badge_${statusInfo.tone}`]}`}>{statusInfo.label}</span>
                        </div>
                        <p className={s.attemptMeta}>
                          {attempt.caseCategory || "Общее"} · Обновлено {formatDate(attempt.updatedAt)}
                          {attempt.ticketStatus ? ` · Тикет: ${TICKET_STATUS_LABELS[attempt.ticketStatus] || attempt.ticketStatus}` : ""}
                        </p>
                      </div>
                      <div className={s.attemptActions}>
                        <Link to={ROUTES.attempt(attempt.id)} className={s.smallButton}>
                          Открыть кейс
                        </Link>
                        {attempt.ticketId && (
                          <Link to={ROUTES.attempt(attempt.id, "chat")} className={s.smallChatButton}>
                            <MessageSquare size={13} /> Диалог ({attempt.questionsCount + attempt.answersCount})
                          </Link>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          <section className={s.activity}>
            <div className={s.activityHead}>
              <div>
                <Activity size={18} />
                <h2>История решений ({attempts.length})</h2>
              </div>
              <div className={s.filterTabs} role="tablist" aria-label="Фильтр истории решений">
                <button
                  type="button"
                  className={historyFilter === "all" ? s.filterActive : ""}
                  onClick={() => setHistoryFilter("all")}
                >
                  Все
                </button>
                <button
                  type="button"
                  className={historyFilter === "active" ? s.filterActive : ""}
                  onClick={() => setHistoryFilter("active")}
                >
                  В работе
                </button>
                <button
                  type="button"
                  className={historyFilter === "completed" ? s.filterActive : ""}
                  onClick={() => setHistoryFilter("completed")}
                >
                  Завершенные
                </button>
              </div>
            </div>

            {filteredHistory.length === 0 ? (
              <div className={s.emptyActivity}>
                По выбранному фильтру решений пока нет.{" "}
                <Link to={ROUTES.cases}>
                  Перейти к кейсам <ArrowUpRight size={14} />
                </Link>
              </div>
            ) : (
              filteredHistory.map((attempt) => {
                const statusInfo = STATUS_META[attempt.status] ?? { label: attempt.status, tone: "neutral" };
                return (
                  <div className={s.attemptRow} key={attempt.id}>
                    <div className={s.attemptRowInfo}>
                      <Link to={ROUTES.attempt(attempt.id)} className={s.attemptRowLink}>
                        <b>{attempt.caseTitle || `Кейс #${String(attempt.caseId).slice(0, 8)}`}</b>
                      </Link>
                      <small>
                        {attempt.caseCategory || "Без категории"} · Создано {formatDate(attempt.createdAt)}
                        {attempt.submittedAt ? ` · Сдано ${formatDate(attempt.submittedAt)}` : ""}
                      </small>
                    </div>
                    <span className={`${s.badge} ${s[`badge_${statusInfo.tone}`]}`}>{statusInfo.label}</span>
                    <strong className={s.scoreCell}>{attempt.score != null ? `${attempt.score}%` : "-"}</strong>
                    <div className={s.rowButtons}>
                      <Link to={ROUTES.attempt(attempt.id)} className={s.rowLink}>
                        Решение
                      </Link>
                      {attempt.ticketId && (
                        <Link to={ROUTES.attempt(attempt.id, "chat")} className={s.rowChatLink}>
                          <MessageSquare size={12} /> Чат
                        </Link>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </section>

          <div className={s.sectionList}>
            {sections.map(({ key, title, addLabel, emptyText, icon: Icon }) => (
              <section className={s.card} key={key}>
                <div className={s.cardTitle}>
                  <div className={s.cardHeading}>
                    <Icon size={19} />
                    <h2>{title}</h2>
                  </div>
                  <button
                    className={s.addActionBtn}
                    onClick={() => openEditor(key)}
                    aria-label={addLabel}
                  >
                    <Plus size={15} /> {addLabel}
                  </button>
                </div>
                {details[key].length === 0 ? (
                  <p className={s.emptySectionText}>{emptyText}</p>
                ) : (
                  details[key].map((item) => (
                    <div className={s.entry} key={item.id}>
                      <div className={s.entryText}>
                        <b>{item.title}</b>
                        {item.subtitle && <p>{item.subtitle}</p>}
                        {item.period && <small>{item.period}</small>}
                      </div>
                      <div className={s.entryActions}>
                        <button
                          onClick={() => setExpanded((v) => ({ ...v, [item.id]: !v[item.id] }))}
                          aria-label="Показать действия"
                        >
                          <ChevronDown size={18} />
                        </button>
                        {expanded[item.id] && (
                          <div className={s.actionMenu}>
                            <button onClick={() => openEditor(key, item)}>Изменить</button>
                            <button onClick={() => removeItem(key, item.id)}>Удалить</button>
                          </div>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </section>
            ))}
          </div>

          <div className={s.footerActions}>
            <button
              className={s.improve}
              onClick={() => showNotice("Советы по улучшению резюме появятся после подключения сервиса рекомендаций")}
            >
              <Sparkles size={25} /> Улучшить резюме
            </button>
            <div className={s.fileName}>
              {resumeName && (
                <span>
                  <FileText size={14} />
                  {resumeName} · локальный предпросмотр
                </span>
              )}
            </div>
            <button className={s.outlineButton} onClick={downloadPdf}>
              <Download size={16} /> Скачать PDF
            </button>
            <label className={s.primaryButton}>
              <Plus size={17} /> Прикрепить
              <input
                type="file"
                accept=".pdf,.doc,.docx"
                onChange={(event) => setResumeName(event.target.files?.[0]?.name || "")}
              />
            </label>
          </div>
          <p className={s.storageHint}>
            Имя, специализация, статистика активности и история кейсов синхронизируются с сервером. Разделы резюме пока сохраняются локально в браузере.
          </p>
        </main>
      </div>

      {editing && (
        <div
          className={s.modalBackdrop}
          role="presentation"
          onMouseDown={(event) => event.target === event.currentTarget && setEditing(null)}
        >
          <div className={s.modal} role="dialog" aria-modal="true" aria-labelledby="edit-title">
            <div className={s.modalHeader}>
              <h2 id="edit-title">{modalTitle}</h2>
              <button onClick={() => setEditing(null)} aria-label="Закрыть">
                <X size={20} />
              </button>
            </div>
            {editing.section === "identity" ? (
              <>
                <label>
                  Имя
                  <input
                    value={draft.firstName || ""}
                    onChange={(e) => setDraft((v) => ({ ...v, firstName: e.target.value }))}
                    placeholder="Имя"
                  />
                </label>
                <label>
                  Фамилия
                  <input
                    value={draft.lastName || ""}
                    onChange={(e) => setDraft((v) => ({ ...v, lastName: e.target.value }))}
                    placeholder="Фамилия"
                  />
                </label>
                <label>
                  Специализация
                  <input
                    value={draft.headline || ""}
                    onChange={(e) => setDraft((v) => ({ ...v, headline: e.target.value }))}
                    placeholder="Например, Java Backend разработчик"
                  />
                </label>
                <button className={s.saveButton} onClick={saveIdentity} disabled={savingIdentity}>
                  {savingIdentity ? "Сохраняем..." : "Сохранить на сервере"}
                </button>
              </>
            ) : editing.section === "skills" || editing.section === "languages" ? (
              <>
                <label>
                  {editing.section === "skills" ? "Навыки через запятую" : "Языки через запятую"}
                  <textarea
                    rows={4}
                    value={draft.value || ""}
                    onChange={(e) => setDraft({ value: e.target.value })}
                  />
                </label>
                <button
                  className={s.saveButton}
                  onClick={() => {
                    setDetails((v) => ({
                      ...v,
                      [editing.section]: (draft.value || "")
                        .split(",")
                        .map((x) => x.trim())
                        .filter(Boolean),
                    }));
                    setEditing(null);
                    showNotice("Список обновлен");
                  }}
                >
                  Сохранить
                </button>
              </>
            ) : (
              <>
                <label>
                  Название
                  <input
                    autoFocus
                    value={draft.title || ""}
                    onChange={(e) => setDraft((v) => ({ ...v, title: e.target.value }))}
                    placeholder="Название"
                  />
                </label>
                <label>
                  Описание
                  <input
                    value={draft.subtitle || ""}
                    onChange={(e) => setDraft((v) => ({ ...v, subtitle: e.target.value }))}
                    placeholder="Краткое описание"
                  />
                </label>
                <label>
                  Период / дополнительные сведения
                  <input
                    value={draft.period || ""}
                    onChange={(e) => setDraft((v) => ({ ...v, period: e.target.value }))}
                    placeholder="2022 - 2026"
                  />
                </label>
                <button className={s.saveButton} onClick={saveSection}>
                  Сохранить
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}