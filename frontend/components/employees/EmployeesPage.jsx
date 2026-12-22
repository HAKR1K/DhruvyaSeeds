import React, { useEffect, useState } from "react";
import { SkeletonLines, SkeletonCards, SkeletonTable, SkeletonTitle } from "../shared/Skeleton.jsx";
import { requestJson } from "../shared/api.js";
import { Brand, Message, PageLink } from "../shared/components.jsx";
import { useLanguage } from "../shared/i18n.jsx";
import { EmployeeAccessModal } from "./EmployeeAccessModal.jsx";
import { askConfirm } from "../shared/confirm.jsx";
import "./employees.css";
import "./employee-fixes.css";

export function EmployeesPage({ user, token, onSignOut, onNavigate }) {
  const { t, lang, n } = useLanguage();
  const [employees, setEmployees] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState("");
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [editingEmployee, setEditingEmployee] = useState(null);
  const [employeeView, setEmployeeView] = useState("active");
  const [isSelecting, setIsSelecting] = useState(false);
  const [selectedIds, setSelectedIds] = useState([]);
  const [accessEmployee, setAccessEmployee] = useState(null);
  const isOrganizer = user.role === "organizer";

  async function authenticatedRequest(url, options = {}) {
    return requestJson(url, {
      ...options,
      headers: { Authorization: `Bearer ${token}`, ...(options.headers || {}) },
    });
  }

  useEffect(() => {
    if (!isOrganizer) {
      setLoading(false);
      return;
    }

    let active = true;
    async function loadEmployees() {
      try {
        const result = await authenticatedRequest("/api/auth/employees");
        if (active) setEmployees(result.employees);
      } catch (error) {
        if (error.status === 401) {
          onSignOut();
          return;
        }
        if (active) {
          setLoadFailed(true);
          setMessage({ type: "error", text: error.message });
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    loadEmployees();
    return () => {
      active = false;
    };
  }, [isOrganizer, token]);

  async function handleSubmitEmployee(event) {
    event.preventDefault();
    setMessage(null);
    setBusy(true);
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const username = form.get("username").trim();
    const phoneNumber = form.get("phoneNumber").trim();
    const password = form.get("password");
    const isEditing = Boolean(editingEmployee);

    try {
      const result = await authenticatedRequest(
        isEditing
          ? `/api/auth/employees/${encodeURIComponent(editingEmployee.id)}`
          : "/api/auth/employees",
        {
          method: isEditing ? "PATCH" : "POST",
          body: JSON.stringify({
            username,
            phoneNumber,
            ...(password ? { password } : {}),
          }),
        },
      );
      setMessage({
        type: "success",
        text: isEditing
          ? result.message
          : t("Employee {username} (EMP {id}) created. Share the username, password, and Organizer ID ({code}) with them.", {
              username: result.user.username,
              id: result.user.emp_id,
              code: user.organizer_code,
            }),
      });
      formElement.reset();
      const employeeResult = await authenticatedRequest("/api/auth/employees");
      setEmployees(employeeResult.employees);
      setIsAddModalOpen(false);
      setEditingEmployee(null);
      if (isEditing) stopSelecting();
    } catch (error) {
      if (error.status === 401) {
        onSignOut();
        return;
      }
      setMessage({ type: "error", text: error.message });
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (!isAddModalOpen) return undefined;

    function closeOnEscape(event) {
      if (event.key === "Escape" && !busy) closeEmployeeModal();
    }

    document.addEventListener("keydown", closeOnEscape);
    return () => document.removeEventListener("keydown", closeOnEscape);
  }, [isAddModalOpen, busy]);

  async function handleCopyOrganizerId() {
    try {
      await navigator.clipboard.writeText(user.organizer_code);
      setMessage({ type: "success", text: t("Organizer ID copied to clipboard.") });
    } catch {
      setMessage({
        type: "error",
        text: t("Could not copy the Organizer ID. Please select and copy it manually."),
      });
    }
  }

  function openAddEmployeeModal() {
    setEditingEmployee(null);
    setMessage(null);
    setIsAddModalOpen(true);
  }

  function openEditEmployeeModal(employee) {
    setEditingEmployee(employee);
    setMessage(null);
    setIsAddModalOpen(true);
  }

  function closeEmployeeModal() {
    if (busy) return;
    setIsAddModalOpen(false);
    setEditingEmployee(null);
  }

  function stopSelecting() {
    setIsSelecting(false);
    setSelectedIds([]);
  }

  function toggleSelected(id) {
    setSelectedIds((ids) =>
      ids.includes(id) ? ids.filter((other) => other !== id) : [...ids, id],
    );
  }

  function showEmployeeView(view) {
    setEmployeeView(view);
    stopSelecting();
  }

  async function handleSelectedAction(targets, action) {
    const count =
      targets.length === 1 ? targets[0].username : t("{count} employees", { count: targets.length });
    const questions = {
      archive: t("Move {count} to the archived list?", { count }),
      restore: t("Restore {count} to the active team?", { count }),
      delete: t("Permanently delete {count}? This cannot be undone.", { count }),
    };
    const confirmed = await askConfirm({
      text: questions[action],
      confirmLabel: action === "delete" ? t("Delete") : action === "archive" ? t("Archive") : t("Restore"),
      danger: action === "delete",
    });
    if (!confirmed) return;

    setBusy(true);
    setMessage(null);
    const succeeded = [];
    const failures = [];
    try {
      for (const employee of targets) {
        const url = `/api/auth/employees/${encodeURIComponent(employee.id)}`;
        try {
          const result = await authenticatedRequest(
            action === "delete" ? url : `${url}/${action}`,
            { method: action === "delete" ? "DELETE" : "PATCH" },
          );
          succeeded.push(t(result.message));
        } catch (error) {
          if (error.status === 401) throw error;
          failures.push(`${employee.username}: ${t(error.message)}`);
        }
      }
      const employeeResult = await authenticatedRequest("/api/auth/employees");
      setEmployees(employeeResult.employees);
      stopSelecting();
      setMessage(
        failures.length
          ? { type: "error", text: [...succeeded, ...failures].join(" ") }
          : { type: "success", text: succeeded.join(" ") },
      );
    } catch (error) {
      if (error.status === 401) {
        onSignOut();
        return;
      }
      setMessage({ type: "error", text: error.message });
    } finally {
      setBusy(false);
    }
  }

  if (!isOrganizer) {
    return (
      <section className="employees-restricted">
        <Brand />
        <h1>{t("Employees")}</h1>
        <p className="intro">
          {t("Only Organizers can create and manage employee accounts.")}
        </p>
        <PageLink
          className="btn btn-primary inline-cta"
          href="/dashboard"
          onNavigate={onNavigate}
        >
          {t("Back to Dashboard")}
        </PageLink>
      </section>
    );
  }

  const activeEmployees = employees.filter((employee) => employee.is_active);
  const archivedEmployees = employees.filter((employee) => !employee.is_active);
  const employeesInView =
    employeeView === "active" ? activeEmployees : archivedEmployees;
  const query = search.trim().toLowerCase();
  const filteredEmployees = query
    ? employeesInView.filter(
        (employee) =>
          employee.username.toLowerCase().includes(query) ||
          (employee.emp_id || "").toLowerCase().includes(query) ||
          (employee.phone_number || "").toLowerCase().includes(query),
      )
    : employeesInView;
  // Only visible cards count, so a search can't hide someone you're about to delete.
  const selectedEmployees = filteredEmployees.filter((employee) =>
    selectedIds.includes(employee.id),
  );

  const now = new Date();
  const joinedThisMonth = activeEmployees.filter((employee) => {
    const joined = new Date(employee.created_at);
    return (
      joined.getMonth() === now.getMonth() &&
      joined.getFullYear() === now.getFullYear()
    );
  }).length;
  const allSelected =
    filteredEmployees.length > 0 &&
    selectedEmployees.length === filteredEmployees.length;

  return (
    <section className="employees-page">
      <header className="team-header">
        <div>
          <h1>{t("Your team")}</h1>
          <p>{t("Manage sign-ins, contact details and access.")}</p>
        </div>
        <button
          className="btn btn-primary team-add"
          type="button"
          onClick={openAddEmployeeModal}
        >
          <span aria-hidden="true">+</span> {t("Add employee")}
        </button>
      </header>

      {!isAddModalOpen && <Message message={message} />}

      <div className="team-layout">
      <div className="team-stats">
        <article className="team-stat">
          <span>{t("Active")}</span>
          <strong>{loading ? "-" : activeEmployees.length}</strong>
          <small>{t("can sign in today")}</small>
        </article>
        <article className="team-stat">
          <span>{t("Joined this month")}</span>
          <strong>{loading ? "-" : joinedThisMonth}</strong>
          <small>{t("new active members")}</small>
        </article>
        <article className="team-stat">
          <span>{t("Archived")}</span>
          <strong>{loading ? "-" : archivedEmployees.length}</strong>
          <small>{t("sign-in disabled")}</small>
        </article>
        <button
          className="team-stat team-stat-code"
          type="button"
          onClick={handleCopyOrganizerId}
          aria-label={t("Copy Organizer ID {code}", { code: user.organizer_code })}
        >
          <span>{t("Organizer ID")}</span>
          <strong>{user.organizer_code}</strong>
          <small>{t("click to copy ⧉")}</small>
        </button>
      </div>

      <section className="team-board" aria-label={t("Employee directory")}>
        <div className="team-toolbar">
          <div className="team-tabs" role="group" aria-label={t("Filter by employee status")}>
            {[
              ["active", t("Active"), activeEmployees.length],
              ["archived", t("Archived"), archivedEmployees.length],
            ].map(([view, label, count]) => (
              <button
                key={view}
                type="button"
                aria-pressed={employeeView === view}
                className={employeeView === view ? "active" : ""}
                onClick={() => showEmployeeView(view)}
              >
                {label} <span>{count}</span>
              </button>
            ))}
          </div>
          <input
            className="team-search"
            type="search"
            aria-label={t("Filter employees by username, ID, or phone number")}
            placeholder={t("Search name, EMP ID, or phone…")}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
          <button
            type="button"
            className={`team-edit${isSelecting ? " active" : ""}`}
            aria-pressed={isSelecting}
            disabled={busy || !employeesInView.length}
            onClick={() => {
              if (isSelecting) {
                stopSelecting();
              } else {
                setMessage(null);
                setIsSelecting(true);
              }
            }}
          >
            {isSelecting ? t("Done") : t("Edit")}
          </button>
        </div>

        {loading ? (
          <SkeletonCards count={8} label={t("Preparing your directory")} />
        ) : filteredEmployees.length ? (
          <ul className={`team-grid${isSelecting ? " selecting" : ""}`} aria-label={t("Employees")}>
            {filteredEmployees.map((employee, index) => {
              const isSelected = selectedIds.includes(employee.id);
              const joined = new Date(employee.created_at).toLocaleDateString("en-IN");
              return (
                <li
                  key={employee.id}
                  className={`team-card${isSelected ? " selected" : ""}${employee.is_active ? "" : " off"}`}
                  style={{ "--i": Math.min(index, 12) }}
                  onClick={(event) => {
                    // Buttons, links and checkboxes inside the card handle their own clicks.
                    if (event.target.closest("a, button, input, label")) return;
                    if (isSelecting) {
                      if (!busy) toggleSelected(employee.id);
                    } else {
                      onNavigate(`/employees/${encodeURIComponent(employee.id)}`);
                    }
                  }}
                >
                  {isSelecting && (
                    <input
                      className="team-card-check"
                      type="checkbox"
                      aria-label={t("Select {username}", { username: n(employee.username) })}
                      checked={isSelected}
                      disabled={busy}
                      onClick={(event) => event.stopPropagation()}
                      onChange={() => toggleSelected(employee.id)}
                    />
                  )}
                  <div className="team-photo" aria-hidden="true">
                    <span>{n(employee.username).charAt(0).toUpperCase()}</span>
                  </div>
                  <div className="team-card-body">
                    <strong className="team-card-name">
                      {isSelecting ? (
                        employee.username
                      ) : (
                        <PageLink href={`/employees/${encodeURIComponent(employee.id)}`} onNavigate={onNavigate}>
                          {employee.username}
                        </PageLink>
                      )}
                    </strong>
                    <span className="id-chip">{t("EMP")} {employee.emp_id}</span>
                    <dl>
                      <div>
                        <dt>{t("Phone")}</dt>
                        <dd>{employee.phone_number || t("Not added")}</dd>
                      </div>
                      <div>
                        <dt>{t("Joined")}</dt>
                        <dd>{joined}</dd>
                      </div>
                    </dl>
                    <span className={`team-status${employee.is_active ? "" : " off"}`}>
                      {employee.is_active ? t("Active") : t("Archived")}
                    </span>
                    {isOrganizer && employee.is_active && !isSelecting && (
                      <button
                        type="button"
                        className="ghost team-access-button"
                        onClick={(event) => {
                          event.stopPropagation();
                          setAccessEmployee(employee);
                        }}
                      >
                        {t("Access")}
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        ) : loadFailed ? null : (
          <div className="team-empty">
            <strong>
              {employeesInView.length
                ? t("No matching employees")
                : employeeView === "active"
                  ? t("Your active team is empty")
                  : t("No archived employees")}
            </strong>
            <span>
              {employeesInView.length
                ? t("Nothing matches “{search}”.", { search: search.trim() })
                : employeeView === "active"
                  ? t("Add an employee to start building your team.")
                  : t("Archived accounts will appear here.")}
            </span>
          </div>
        )}
      </section>

      </div>

      {isSelecting && !isAddModalOpen && (
        <div className="team-dock" role="toolbar" aria-label={t("Selected employee actions")}>
          <span className="team-dock-count">
            <strong>{selectedEmployees.length}</strong> {t("selected")}
          </span>
          {employeeView === "active" ? (
            <>
              <button
                type="button"
                onClick={() => openEditEmployeeModal(selectedEmployees[0])}
                disabled={busy || selectedEmployees.length !== 1}
              >
                {t("Update")}
              </button>
              {selectedEmployees.length !== 1 && (
                <span className="team-dock-hint">{t("Select exactly one employee to update")}</span>
              )}
              <button
                type="button"
                onClick={() => handleSelectedAction(selectedEmployees, "archive")}
                disabled={busy || !selectedEmployees.length}
              >
                {t("Archive")}
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => handleSelectedAction(selectedEmployees, "restore")}
              disabled={busy || !selectedEmployees.length}
            >
              {t("Restore")}
            </button>
          )}
          <button
            type="button"
            className="danger"
            onClick={() => handleSelectedAction(selectedEmployees, "delete")}
            disabled={busy || !selectedEmployees.length}
          >
            {t("Delete")}
          </button>
          <button type="button" className="ghost" onClick={stopSelecting} disabled={busy}>
            {t("Cancel")}
          </button>
        </div>
      )}

      {accessEmployee && (
        <EmployeeAccessModal
          employee={accessEmployee}
          token={token}
          onClose={() => setAccessEmployee(null)}
          onSignOut={onSignOut}
          onSaved={(text) => {
            setAccessEmployee(null);
            setMessage({ type: "success", text });
          }}
        />
      )}

      {isAddModalOpen && (
        <div className="employees-modal-backdrop" role="presentation">
          <section
            className="employees-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="add-employee-heading"
            aria-describedby="employee-modal-description"
          >
            <div className="employees-modal-heading">
              <div>
                <span className="employees-section-kicker">
                  {editingEmployee ? t("Update team member") : t("Team onboarding")}
                </span>
                <h2 id="add-employee-heading">
                  {editingEmployee ? t("Edit employee") : t("Add employee")}
                </h2>
                <p id="employee-modal-description">
                  {editingEmployee
                    ? t("Update this employee’s contact details or set a new password.")
                    : t("Create a secure sign-in for a new member of your team.")}
                </p>
              </div>
              <button
                className="employees-modal-close"
                type="button"
                onClick={closeEmployeeModal}
                disabled={busy}
                aria-label={t("Close add employee dialog")}
              >
                ×
              </button>
            </div>
            <div className="employees-organizer-note">
              {t("Employee sign-in uses your Organizer ID")}{" "}
              <strong>{user.organizer_code}</strong>.
            </div>
            <form onSubmit={handleSubmitEmployee}>
              <label>
                {t("Employee username")}
                <input
                  name="username"
                  autoComplete="off"
                  autoFocus
                  required
                  minLength="3"
                  maxLength="50"
                  placeholder={t("e.g. anita.field")}
                  defaultValue={editingEmployee?.username || ""}
                />
              </label>
              <label>
                {t("Phone number")}
                <input
                  name="phoneNumber"
                  type="tel"
                  autoComplete="tel"
                  required
                  minLength="5"
                  maxLength="30"
                  placeholder={t("Enter a contact number")}
                  defaultValue={editingEmployee?.phone_number || ""}
                />
              </label>
              <label>
                {editingEmployee ? t("New password (optional)") : t("Temporary password")}
                <input
                  name="password"
                  type="password"
                  autoComplete="new-password"
                  required={!editingEmployee}
                  minLength={editingEmployee ? undefined : 8}
                  placeholder={
                    editingEmployee ? t("Leave blank to keep current password") : t("At least 8 characters")
                  }
                />
              </label>
              <p className="employees-password-note">
                {editingEmployee
                  ? t("Only enter a password if you want to replace the current one.")
                  : t("Share the temporary password and Organizer ID with the employee securely.")}
              </p>
              <div className="employees-modal-actions">
                <button
                  className="btn btn-secondary"
                  type="button"
                  onClick={closeEmployeeModal}
                  disabled={busy}
                >
                  {t("Cancel")}
                </button>
                <button className="btn btn-primary" type="submit" disabled={busy}>
                  {busy
                    ? editingEmployee
                      ? t("Saving changes…")
                      : t("Creating employee…")
                    : editingEmployee
                      ? t("Save changes")
                      : t("Create employee")}
                </button>
              </div>
              <Message message={message} />
            </form>
          </section>
        </div>
      )}
    </section>
  );
}
