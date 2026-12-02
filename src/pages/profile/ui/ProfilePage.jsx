import { useEffect, useState } from "react";
import { Link, Navigate } from "react-router";
import {
  Activity, ArrowUpRight, BriefcaseBusiness, Check, ChevronDown, Download,
  FileText, GraduationCap,
  LoaderCircle, LogOut, Pencil, Plus, ShieldCheck, Sparkles, UserRound,
  Wrench, X,
} from "lucide-react";
import { useSessionStore } from "@/entities/session";
import { ROUTES } from "@/shared/config/routes";
import { getMyAttempts, getMyProfile } from "../api/profile";
import s from "./ProfilePage.module.css";

const STORAGE_KEY = "career-start.profile-details.v1";
const initialDetails = {
  displayName: "",
  headline: "Начинающий специалист",
  education: [],
  experience: [],
  projects: [],
  skills: ["React", "TypeScript", "CSS / SCSS", "Figma", "Git", "Node.js"],
  languages: ["Русский — C2", "English — B2"],
};

const sections = [
  { key: "education", title: "Образование", icon: GraduationCap, fields: [
    ["title", "Учебное заведение"], ["subtitle", "Факультет / специальность"], ["period", "Период и степень"],
  ]},
  { key: "experience", title: "Опыт работы", icon: BriefcaseBusiness, fields: [
    ["title", "Должность и компания"], ["subtitle", "Чем занимались"], ["period", "Период и формат"],
  ]},
  { key: "projects", title: "Проекты", icon: Wrench, fields: [
    ["title", "Название проекта"], ["subtitle", "Технологии и описание"], ["period", "Год / ссылка"],
  ]},
];

function readDetails() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
    return saved ? { ...initialDetails, ...saved } : initialDetails;
  } catch {
    return initialDetails;
  }
}

function formatDate(value) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("ru-RU", { month: "long", year: "numeric" }).format(new Date(value));
}

export function ProfilePage() {
  const user = useSessionStore((state) => state.user);
  const accessToken = useSessionStore((state) => state.accessToken);
  const clearSession = useSessionStore((state) => state.clearSession);
  const [profile, setProfile] = useState(user);
  const [attempts, setAttempts] = useState([]);
  const [details, setDetails] = useState(readDetails);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState(null);
  const [draft, setDraft] = useState({});
  const [expanded, setExpanded] = useState({});
  const [notice, setNotice] = useState("");
  const [resumeName, setResumeName] = useState("");

  useEffect(() => {
    if (!accessToken) return;
    let active = true;
    Promise.all([getMyProfile(), getMyAttempts()])
      .then(([me, attemptPage]) => {
        if (!active) return;
        setProfile(me);
        setAttempts(attemptPage?.items ?? []);
      })
      .catch((err) => {
        if (active) setError(err.message || "Не удалось загрузить данные профиля");
      })
      .finally(() => active && setLoading(false));
    return () => { active = false; };
  }, [accessToken]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(details));
  }, [details]);

  const completed = attempts.filter((item) => item.status === "COMPLETED");
  const scored = attempts.filter((item) => Number.isFinite(item.score));
  const average = scored.length
    ? Math.round(scored.reduce((sum, item) => sum + item.score, 0) / scored.length)
    : 0;
  const progress = attempts.length ? Math.round((completed.length / attempts.length) * 100) : 0;
  const displayName = details.displayName || profile?.firstName && `${profile.firstName} ${profile.lastName || ""}`.trim() || profile?.email?.split("@")[0] || "Ваш профиль";

  const openEditor = (section, item = null) => {
    setEditing({ section, id: item?.id ?? null });
    setDraft(item ? { ...item } : { title: "", subtitle: "", period: "" });
  };
  const saveSection = () => {
    const { section, id } = editing;
    if (!draft.title?.trim()) return;
    setDetails((current) => ({
      ...current,
      [section]: id
        ? current[section].map((item) => item.id === id ? { ...draft } : item)
        : [...current[section], { ...draft, id: crypto.randomUUID() }],
    }));
    setEditing(null);
    setNotice("Изменения сохранены в этом браузере");
    window.setTimeout(() => setNotice(""), 3200);
  };
  const removeItem = (section, id) => {
    setDetails((current) => ({ ...current, [section]: current[section].filter((item) => item.id !== id) }));
  };
  const handleLogout = () => {
    clearSession();
    window.location.assign(ROUTES.login);
  };
  const downloadPdf = () => window.print();

  if (!accessToken) return <Navigate to={ROUTES.login} replace />;

  return (
    <div className={s.page}>
      <div className={s.shell}>
        <aside className={s.sidebar}>
          <div className={s.identity}>
            <div className={s.avatarWrap}>
              <div className={s.avatar}><UserRound size={52} strokeWidth={1.3} /></div>
              <button className={s.avatarEdit} aria-label="Изменить имя" onClick={() => openEditor("identity")}><Pencil size={13} /></button>
            </div>
            <h1>{displayName}</h1>
            <p className={s.role}>{details.headline}</p>
            <div className={s.userMeta}>
              <span>ID {profile?.id ? String(profile.id).slice(0, 8) : "—"}</span>
              <span className={s.active}><i /> Активен</span>
            </div>
          </div>

          <div className={s.stats}>
            <div><strong>{attempts.length}</strong><span>Попыток</span></div>
            <div><strong>{average ? `${average}%` : "—"}</strong><span>Средний балл</span></div>
            <div><strong>{progress}%</strong><span>Завершено</span></div>
          </div>

          <section className={s.tariff}>
            <p className={s.sideLabel}>ТАРИФНЫЙ СТАТУС</p>
            <div className={s.plan}><ShieldCheck size={23} /><div><b>Базовый доступ</b><small>Доступ к профилю и кейсам</small></div></div>
          </section>

          <section className={s.sideSection}>
            <div className={s.sideHeading}><span>Навыки</span><button onClick={() => openEditor("skills")} aria-label="Редактировать навыки"><Pencil size={13}/></button></div>
            <div className={s.tags}>{details.skills.map((skill, i) => <span key={skill} className={i % 3 === 1 ? s.greenTag : i % 4 === 3 ? s.redTag : ""}>{skill}</span>)}</div>
          </section>
          <section className={s.sideSection}>
            <div className={s.sideHeading}><span>Языки</span><button onClick={() => openEditor("languages")} aria-label="Редактировать языки"><Pencil size={13}/></button></div>
            <div className={s.tags}>{details.languages.map((language) => <span key={language}>{language}</span>)}</div>
          </section>
          <button className={s.logout} onClick={handleLogout}><LogOut size={15}/> Выйти из аккаунта</button>
        </aside>

        <main className={s.content}>
          <div className={s.mobileHeading}>
            <span>Личный кабинет</span>
            <button onClick={handleLogout}><LogOut size={16}/> Выйти</button>
          </div>
          {error && <div className={s.error} role="alert">{error}</div>}
          {notice && <div className={s.notice} role="status"><Check size={15}/>{notice}</div>}
          {loading && <div className={s.loading}><LoaderCircle className={s.spin} size={20}/> Загружаем данные из Career Start API…</div>}

          <div className={s.sectionList}>
            {sections.map(({ key, title, icon: Icon }) => (
              <section className={s.card} key={key}>
                <div className={s.cardTitle}>
                  <div className={s.cardHeading}><Icon size={19}/><h2>{title}</h2></div>
                  <button className={s.addButton} onClick={() => openEditor(key)} aria-label={`Добавить: ${title}`}><Plus size={22}/></button>
                </div>
                {details[key].length === 0 ? (
                  <button className={s.emptyRow} onClick={() => openEditor(key)}>Добавить информацию о {key === "education" ? "образовании" : key === "experience" ? "работе" : "проекте"} <span>＋</span></button>
                ) : details[key].map((item) => (
                  <div className={s.entry} key={item.id}>
                    <div className={s.entryText}>
                      <b>{item.title}</b>
                      {item.subtitle && <p>{item.subtitle}</p>}
                      {item.period && <small>{item.period}</small>}
                    </div>
                    <div className={s.entryActions}>
                      <button onClick={() => setExpanded((v) => ({ ...v, [item.id]: !v[item.id] }))} aria-label="Показать действия"><ChevronDown size={18}/></button>
                      {expanded[item.id] && <div className={s.actionMenu}><button onClick={() => openEditor(key, item)}>Изменить</button><button onClick={() => removeItem(key, item.id)}>Удалить</button></div>}
                    </div>
                  </div>
                ))}
              </section>
            ))}
          </div>

          <section className={s.activity}>
            <div className={s.activityHead}><div><Activity size={18}/><h2>Активность на платформе</h2></div><span>Данные API</span></div>
            {attempts.length === 0 ? (
              <div className={s.emptyActivity}>Пока нет попыток прохождения кейсов. <Link to={ROUTES.home}>Перейти к платформе <ArrowUpRight size={14}/></Link></div>
            ) : attempts.slice(0, 4).map((attempt) => (
              <div className={s.attempt} key={attempt.id}>
                <div><b>Кейс #{String(attempt.caseId).slice(0, 8)}</b><small>{formatDate(attempt.createdAt)}</small></div>
                <span className={s.status}>{attempt.status}</span>
                <strong>{attempt.score != null ? `${attempt.score}%` : "—"}</strong>
              </div>
            ))}
          </section>

          <div className={s.footerActions}>
            <button className={s.improve} onClick={() => setNotice("Советы по улучшению резюме появятся после подключения сервиса рекомендаций")}><Sparkles size={25}/> Улучшить резюме</button>
            <div className={s.fileName}>{resumeName && <span><FileText size={14}/>{resumeName} · не загружен</span>}</div>
            <button className={s.outlineButton} onClick={downloadPdf}><Download size={16}/> Скачать PDF</button>
            <label className={s.primaryButton}><Plus size={17}/> Прикрепить<input type="file" accept=".pdf,.doc,.docx" onChange={(event) => setResumeName(event.target.files?.[0]?.name || "")}/></label>
          </div>
          <p className={s.storageHint}>Образование, опыт, проекты, навыки и языки пока сохраняются локально в этом браузере. Профиль и история попыток загружаются с сервера. Выбор файла резюме пока не отправляет его в хранилище.</p>
        </main>
      </div>

      {editing && (
        <div className={s.modalBackdrop} role="presentation" onMouseDown={(event) => event.target === event.currentTarget && setEditing(null)}>
          <div className={s.modal} role="dialog" aria-modal="true" aria-labelledby="edit-title">
            <div className={s.modalHeader}><h2 id="edit-title">{editing.section === "identity" ? "Профиль" : editing.section === "skills" ? "Навыки" : editing.section === "languages" ? "Языки" : editing.id ? "Редактировать" : "Добавить раздел"}</h2><button onClick={() => setEditing(null)} aria-label="Закрыть"><X size={20}/></button></div>
            {editing.section === "identity" ? <>
              <label>Отображаемое имя<input value={details.displayName} onChange={(e) => setDetails((v) => ({ ...v, displayName: e.target.value }))} placeholder="Имя Фамилия"/></label>
              <label>Специализация<input value={details.headline} onChange={(e) => setDetails((v) => ({ ...v, headline: e.target.value }))} placeholder="Например, Frontend-разработчик"/></label>
              <p className={s.formHint}>Имя и специализация сохраняются локально. Серверный профиль пока поддерживает только email и роль.</p>
              <button className={s.saveButton} onClick={() => { setEditing(null); setNotice("Изменения сохранены в этом браузере"); }}>Сохранить</button>
            </> : editing.section === "skills" || editing.section === "languages" ? <>
              <label>{editing.section === "skills" ? "Навыки через запятую" : "Языки через запятую"}<textarea rows={4} value={(editing.section === "skills" ? details.skills : details.languages).join(", ")} onChange={(e) => setDraft({ value: e.target.value })}/></label>
              <button className={s.saveButton} onClick={() => { setDetails((v) => ({ ...v, [editing.section]: (draft.value || "").split(",").map((x) => x.trim()).filter(Boolean) })); setEditing(null); }}>Сохранить</button>
            </> : <>
              <label>Название<input autoFocus value={draft.title || ""} onChange={(e) => setDraft((v) => ({ ...v, title: e.target.value }))} placeholder="Название"/></label>
              <label>Описание<input value={draft.subtitle || ""} onChange={(e) => setDraft((v) => ({ ...v, subtitle: e.target.value }))} placeholder="Краткое описание"/></label>
              <label>Период / дополнительные сведения<input value={draft.period || ""} onChange={(e) => setDraft((v) => ({ ...v, period: e.target.value }))} placeholder="2022 — 2025"/></label>
              <button className={s.saveButton} onClick={saveSection}>Сохранить</button>
            </>}
          </div>
        </div>
      )}
    </div>
  );
}
