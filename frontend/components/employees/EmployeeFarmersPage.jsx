import React, { useEffect, useState } from "react";
import { SkeletonLines, SkeletonCards, SkeletonTable, SkeletonTitle } from "../shared/Skeleton.jsx";
import { requestJson } from "../shared/api.js";
import { Message, PageLink } from "../shared/components.jsx";
import { useLanguage } from "../shared/i18n.jsx";
import "./employee-farmers.css";

export function EmployeeFarmersPage({ token, employeeId, onSignOut, onNavigate }) {
  const { t, n } = useLanguage();
  const [employee, setEmployee] = useState(null);
  const [farmers, setFarmers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState(null);

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setMessage(null);
      try {
        const headers = { Authorization: `Bearer ${token}` };
        const [teamResult, farmersResult] = await Promise.all([
          requestJson("/api/auth/employees", { headers }),
          requestJson("/api/farmers", { headers }),
        ]);
        if (!active) return;
        const found = teamResult.employees.find((item) => item.id === employeeId) || null;
        setEmployee(found);
        setFarmers(
          found ? farmersResult.farmers.filter((farmer) => farmer.emp_id === found.emp_id) : [],
        );
      } catch (error) {
        if (!active) return;
        if (error.status === 401) {
          onSignOut();
          return;
        }
        setMessage({ type: "error", text: error.message });
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [employeeId, token]);

  const backLink = (
    <PageLink className="records-back-pill" href="/employees" onNavigate={onNavigate}>
      ← {t("Employees")}
    </PageLink>
  );

  if (loading) {
    return (
      <section className="employee-farmers-page">
        {backLink}
        <SkeletonTable rows={6} columns={4} label={t("Loading farmers…")} />
      </section>
    );
  }

  if (!employee) {
    return (
      <section className="employee-farmers-page">
        {backLink}
        <Message message={message || { type: "error", text: t("Employee not found.") }} />
      </section>
    );
  }

  return (
    <section className="employee-farmers-page">
      {backLink}
      <header className="employee-farmers-head">
        <span className="employee-farmers-avatar" aria-hidden="true">
          {n(employee.username).charAt(0).toUpperCase()}
        </span>
        <div>
          <h1>{n(employee.username)}</h1>
          <p>
            {t("EMP")} {employee.emp_id} · {farmers.length} {farmers.length === 1 ? t("farmer") : t("farmers")}
          </p>
        </div>
      </header>
      <Message message={message} />
      <section className="panel-card employee-farmers-card">
        {farmers.length ? (
          <div className="table-scroll">
            <table className="employee-farmers-table">
              <thead>
                <tr>
                  <th>{t("S.No")}</th>
                  <th>{t("Farmer ID")}</th>
                  <th>{t("Farmer name")}</th>
                  <th>{t("Village")}</th>
                </tr>
              </thead>
              <tbody>
                {farmers.map((farmer, index) => (
                  <tr key={farmer.id}>
                    <td>{index + 1}</td>
                    <td><span className="records-id-chip">{farmer.farmer_id}</span></td>
                    <td className="employee-farmers-name">{n(farmer.farmer_name)}</td>
                    <td><span className="village-pill">{n(farmer.village)}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="records-empty">{t("{name} has not added any farmers yet.", { name: employee.username })}</div>
        )}
      </section>
    </section>
  );
}
