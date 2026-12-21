import { useCallback, useEffect, useState } from "react";
import { Link, Navigate } from "react-router";
import { LoaderCircle, RefreshCw, ShieldCheck } from "lucide-react";
import { api } from "@/shared/api";
import { ROUTES } from "@/shared/config/routes";
import { useSessionStore } from "@/entities/session";
import s from "./AdminPage.module.css";

export function AdminPage() {
  const user = useSessionStore((state) => state.user);
  const accessToken = useSessionStore((state) => state.accessToken);
  const isInitialized = useSessionStore((state) => state.isInitialized);

  const [tab, setTab] = useState("users");
  const [users, setUsers] = useState([]);
  const [logs, setLogs] = useState([]);
  const [stages, setStages] = useState([]);
  const [payments, setPayments] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const isAdmin = user?.role === "ADMIN";

  const loadAdminData = useCallback(async () => {
    if (!accessToken || !isAdmin) return;
    setLoading(true);
    setError("");
    try {
      const [usersRes, logsRes, stagesRes, paymentsRes] = await Promise.all([
        api.get("/admin/users?page=1&limit=50"),
        api.get("/admin/audit-logs?page=1&limit=30"),
        api.get("/admin/analytics/stages?page=1&limit=30"),
        api.get("/admin/payments?page=1&limit=30"),
      ]);
      setUsers(usersRes?.items ?? []);
      setLogs(logsRes?.items ?? []);
      setStages(stagesRes?.items ?? []);
      setPayments(paymentsRes?.items ?? []);
    } catch (err) {
      setError(err.message || "Не удалось загрузить данные администратора");
    } finally {
      setLoading(false);
    }
  }, [accessToken, isAdmin]);

  useEffect(() => {
    if (!accessToken || !isAdmin) return;
    let active = true;
    Promise.resolve().then(() => {
      if (active) loadAdminData();
    });
    return () => {
      active = false;
    };
  }, [accessToken, isAdmin, loadAdminData]);

  const handleRoleChange = async (userId, role) => {
    setError("");
    try {
      await api.patch(`/admin/users/${userId}/role`, { role });
      setNotice("Роль пользователя обновлена");
      await loadAdminData();
    } catch (err) {
      setError(err.message || "Не удалось изменить роль");
    }
  };

  const handleToggleBlock = async (userId, blocked) => {
    setError("");
    try {
      await api.patch(`/admin/users/${userId}/block`, { blocked });
      setNotice(blocked ? "Пользователь заблокирован" : "Пользователь разблокирован");
      await loadAdminData();
    } catch (err) {
      setError(err.message || "Не удалось изменить статус блокировки");
    }
  };

  if (!isInitialized) {
    return (
      <div className={s.page}>
        <div className={s.loading}><LoaderCircle size={18} className={s.spin} /> Проверка сессии...</div>
      </div>
    );
  }

  if (!accessToken) return <Navigate to={ROUTES.login} replace />;
  if (!isAdmin) {
    return (
      <div className={s.page}>
        <div className={s.container}>
          <div className={s.error}>Доступ разрешен только для роли ADMIN.</div>
          <Link to={ROUTES.profile} className={s.backLink}>Вернуться в профиль</Link>
        </div>
      </div>
    );
  }

  return (
    <div className={s.page}>
      <div className={s.container}>
        <header className={s.header}>
          <div>
            <h1><ShieldCheck size={24} /> Панель администратора</h1>
            <p>Пользователи и роли, аудит, витрина переходов SCD Type 2 и платежи.</p>
          </div>
          <div className={s.actions}>
            <button type="button" className={s.refreshBtn} onClick={loadAdminData} disabled={loading}>
              <RefreshCw size={14} /> Обновить
            </button>
            <Link to={ROUTES.profile} className={s.backLink}>В профиль</Link>
          </div>
        </header>

        {error && <div className={s.error}>{error}</div>}
        {notice && <div className={s.notice}>{notice}</div>}

        <div className={s.tabs}>
          <button type="button" className={tab === "users" ? s.tabActive : s.tab} onClick={() => setTab("users")}>
            Пользователи ({users.length})
          </button>
          <button type="button" className={tab === "stages" ? s.tabActive : s.tab} onClick={() => setTab("stages")}>
            Витрина этапов SCD2 ({stages.length})
          </button>
          <button type="button" className={tab === "payments" ? s.tabActive : s.tab} onClick={() => setTab("payments")}>
            Платежи ({payments.length})
          </button>
          <button type="button" className={tab === "logs" ? s.tabActive : s.tab} onClick={() => setTab("logs")}>
            Аудит ({logs.length})
          </button>
        </div>

        {tab === "users" && (
          <section className={s.card}>
            <h2>Пользователи</h2>
            <div className={s.list}>
              {users.map((u) => (
                <div key={u.id} className={s.userRow}>
                  <div>
                    <b>{u.email}</b>
                    <small>
                      {[u.firstName, u.lastName].filter(Boolean).join(" ") || "Без имени"} ·{" "}
                      {u.isBlocked ? "Заблокирован" : "Активен"}
                    </small>
                  </div>
                  <div className={s.rowControls}>
                    <select
                      value={u.role}
                      onChange={(e) => handleRoleChange(u.id, e.target.value)}
                      aria-label={`Роль для ${u.email}`}
                    >
                      <option value="CLIENT">CLIENT</option>
                      <option value="EXPERT">EXPERT</option>
                      <option value="ADMIN">ADMIN</option>
                    </select>
                    <button
                      type="button"
                      className={u.isBlocked ? s.unblockBtn : s.blockBtn}
                      onClick={() => handleToggleBlock(u.id, !u.isBlocked)}
                    >
                      {u.isBlocked ? "Разблокировать" : "Блокировать"}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {tab === "stages" && (
          <section className={s.card}>
            <h2>Витрина этапов кейсов (SCD Type 2)</h2>
            <div className={s.list}>
              {stages.map((st) => (
                <div key={st.id} className={s.logRow}>
                  <div className={s.logTop}>
                    <b>{st.stage}</b>
                    <small>
                      {new Date(st.validFromDttm).toLocaleString("ru-RU")} -{" "}
                      {st.validToDttm ? new Date(st.validToDttm).toLocaleString("ru-RU") : "ACTIVE"}
                    </small>
                  </div>
                  <p>
                    case_id: {String(st.caseId).slice(0, 8)} · user_id: {String(st.userId).slice(0, 8)} · expert_id:{" "}
                    {st.expertId ? String(st.expertId).slice(0, 8) : "null"}
                  </p>
                </div>
              ))}
            </div>
          </section>
        )}

        {tab === "payments" && (
          <section className={s.card}>
            <h2>Платежи пользователей</h2>
            <div className={s.list}>
              {payments.map((p) => (
                <div key={p.id} className={s.logRow}>
                  <div className={s.logTop}>
                    <b>{p.userEmail} - {p.amount} {p.currency}</b>
                    <small>{new Date(p.paidAt).toLocaleString("ru-RU")}</small>
                  </div>
                  <p>Тип: {p.paymentType} · Статус: {p.status}</p>
                </div>
              ))}
            </div>
          </section>
        )}

        {tab === "logs" && (
          <section className={s.card}>
            <h2>Системный журнал аудита</h2>
            <div className={s.list}>
              {logs.map((log) => (
                <div key={log.id} className={s.logRow}>
                  <div className={s.logTop}>
                    <b>{log.action}</b>
                    <small>{new Date(log.createdAt).toLocaleString("ru-RU")}</small>
                  </div>
                  <p>{log.entityName} ({String(log.entityId).slice(0, 8)}): {log.details}</p>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}