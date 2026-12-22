import React, { useEffect, useState } from "react";
import { SkeletonLines, SkeletonCards, SkeletonTable, SkeletonTitle } from "../shared/Skeleton.jsx";
import { requestJson } from "../shared/api.js";
import { Message } from "../shared/components.jsx";
import { formatCurrency, formatRecordDate } from "../shared/formatters.js";
import { useLanguage } from "../shared/i18n.jsx";
import { askConfirm } from "../shared/confirm.jsx";
import "./fertilizers.css";

export function FertilizersPage({ user, token, onSignOut }) {
  const { t, n } = useLanguage();
  const [warehouse, setWarehouse] = useState({
    fertilizers: [],
    statistics: {},
  });
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null);
  const [gstMode, setGstMode] = useState("percentage");
  const [selectedFertilizerId, setSelectedFertilizerId] = useState("");
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState(null);
  const [selecting, setSelecting] = useState(false);
  // Companies this user can stock: employees only get their edit companies.
  const [stockCompanies, setStockCompanies] = useState([]);
  const isAdmin = user.role === "organizer";

  useEffect(() => {
    if (!isAddOpen) return undefined;
    function closeOnEscape(event) {
      if (event.key === "Escape" && !busy) setIsAddOpen(false);
    }
    document.addEventListener("keydown", closeOnEscape);
    return () => document.removeEventListener("keydown", closeOnEscape);
  }, [isAddOpen, busy]);

  function openAddForm() {
    setEditing(null);
    setMessage(null);
    setGstMode("percentage");
    setIsAddOpen(true);
  }

  function openEditForm() {
    const item = warehouse.fertilizers.find((entry) => entry.id === selectedFertilizerId);
    if (!item) return;
    setEditing(item);
    setMessage(null);
    // The saved value is the GST amount, so edit it as an amount.
    setGstMode("amount");
    setIsAddOpen(true);
  }

  function stopSelecting() {
    setSelecting(false);
    setSelectedFertilizerId("");
  }

  async function handleRejectDelete(item) {
    setBusy(true);
    setMessage(null);
    try {
      const result = await authenticatedRequest(
        `/api/fertilizers/${encodeURIComponent(item.id)}/reject-delete`,
        { method: "POST" },
      );
      setMessage({ type: "success", text: result.message });
      await loadWarehouse();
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

  async function authenticatedRequest(url, options = {}) {
    return requestJson(url, {
      ...options,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(options.headers || {}),
      },
    });
  }

  async function loadWarehouse() {
    const result = await authenticatedRequest("/api/fertilizers");
    setWarehouse(result);
  }

  useEffect(() => {
    let active = true;
    async function init() {
      try {
        const result = await authenticatedRequest("/api/fertilizers");
        if (active) setWarehouse(result);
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
    init();
    return () => {
      active = false;
    };
  }, [token]);

  useEffect(() => {
    let active = true;
    const isEmployee = user.role === "employee";
    requestJson(isEmployee ? "/api/access/me" : "/api/access/companies", {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((result) => {
        if (!active) return;
        const list = isEmployee
          ? (result.companies || []).filter((item) => item.access === "edit").map((item) => ({ key: item.companyKey, name: item.companyName || item.companyKey }))
          : (result.companies || []).map((item) => ({ key: item.company_key, name: item.company_name }));
        setStockCompanies(list);
      })
      .catch(() => {
        if (active) setStockCompanies([]);
      });
    return () => {
      active = false;
    };
  }, [user.role, token]);

  async function handleAddStock(event) {
    event.preventDefault();
    setMessage(null);
    setBusy(true);
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    try {
      const url = editing
        ? `/api/fertilizers/${encodeURIComponent(editing.id)}`
        : "/api/fertilizers";
      const result = await authenticatedRequest(url, {
        method: editing ? "PATCH" : "POST",
        body: JSON.stringify({
          fertilizerName: String(form.get("fertilizerName") || "").trim(),
          packageAmount: form.get("packageAmount"),
          packageUnit: String(form.get("packageUnit") || ""),
          cost: form.get("cost"),
          sellPrice: form.get("sellPrice"),
          quantityBought: form.get("quantityBought"),
          gstMode: String(form.get("gstMode") || "percentage"),
          gstValue: form.get("gstValue"),
          ...(editing ? {} : { companyKey: String(form.get("companyKey") || "") }),
        }),
      });
      setMessage({ type: "success", text: result.message });
      formElement.reset();
      setIsAddOpen(false);
      if (editing) stopSelecting();
      await loadWarehouse();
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

  async function handleDelete(selected) {
    if (!selected) return;
    const label = `${n(selected.fertilizer_name)} (${selected.package_size})`;
    const confirmed = await askConfirm({
      text: isAdmin
        ? t("Delete {label} from the warehouse?", { label })
        : t("Ask the Admin to approve deleting {label}?", { label }),
      confirmLabel: isAdmin ? t("Delete") : t("Request delete"),
      danger: isAdmin,
    });
    if (!confirmed) return;

    setBusy(true);
    setMessage(null);
    try {
      const result = await authenticatedRequest(
        `/api/fertilizers/${encodeURIComponent(selected.id)}`,
        { method: "DELETE" },
      );
      setMessage({ type: "success", text: result.message });
      stopSelecting();
      await loadWarehouse();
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

  const { fertilizers, statistics } = warehouse;
  const currency = (value) => formatCurrency(value);
  const query = search.trim().toLowerCase();
  const shown = fertilizers.filter((item) =>
    `${n(item.fertilizer_name)} ${item.package_size}`.toLowerCase().includes(query),
  );
  const total = (field, items = shown) => items.reduce((sum, item) => sum + Number(item[field]), 0);
  // One section per company, plus common stock that any company's farmer can use.
  const sections = (() => {
    const groups = new Map();
    for (const item of shown) {
      const key = item.company_key || "__common__";
      if (!groups.has(key)) {
        groups.set(key, {
          key,
          common: !item.company_key,
          title: item.company_key ? n(item.company_name || item.company_key) : t("Common stock"),
          subtitle: item.company_key ? t("Only for this company's farmers") : t("Any company's farmers can use this"),
          items: [],
        });
      }
      groups.get(key).items.push(item);
    }
    return [...groups.values()].sort((a, b) =>
      a.common === b.common ? a.title.localeCompare(b.title) : a.common ? -1 : 1,
    );
  })();

  const selectedItem = fertilizers.find((item) => item.id === selectedFertilizerId);
  const requests = fertilizers.filter((item) => item.delete_requested_at);
  const [amount, unit] = (editing?.package_size || "").split(" ");

  return (
    <section className="fertilizers-page">
      {!isAddOpen && <Message message={message} />}

      {loading ? (
        <SkeletonTable rows={8} columns={7} label={t("Loading warehouse…")} />
      ) : (
        <>
          <section className="fertilizer-stats" aria-label={t("Warehouse financial statistics")}>
            <article className="fertilizer-stat-card">
              <span>{t("Total purchase cost (excl. GST)")}</span>
              <strong>{currency(statistics.total_purchase_cost)}</strong>
            </article>
            <article className="fertilizer-stat-card">
              <span>{t("Total sales revenue")}</span>
              <strong>{currency(statistics.total_sales_revenue)}</strong>
            </article>
            <article className="fertilizer-stat-card fertilizer-stat-stock">
              <span>{t("Gross profit (excl. GST)")}</span>
              <strong>{currency(statistics.gross_profit)}</strong>
            </article>
            <article className="fertilizer-stat-card fertilizer-stat-value">
              <span>{t("Remaining stock cost")}</span>
              <strong>{currency(statistics.remaining_stock_cost)}</strong>
            </article>
          </section>

          {isAdmin && requests.length > 0 && (
            <section className="fz-requests" aria-label={t("Delete requests awaiting approval")}>
              <h2>{t("Waiting for your approval")}</h2>
              <ul>
                {requests.map((item) => (
                  <li key={item.id}>
                    <span>
                      <strong>{item.delete_requested_by_name || t("An employee")}</strong> {t("wants to delete")}{" "}
                      <strong>{n(item.fertilizer_name)}</strong> ({item.package_size}), {item.stock_available} {t("in stock")}
                    </span>
                    <button type="button" className="approve" disabled={busy} onClick={() => handleDelete(item)}>
                      {t("Approve delete")}
                    </button>
                    <button type="button" disabled={busy} onClick={() => handleRejectDelete(item)}>
                      {t("Keep it")}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section className="panel-card fz-board" aria-labelledby="fertilizer-inventory-heading">
            <div className="fz-toolbar">
              <h2 id="fertilizer-inventory-heading">
                {t("Warehouse stock")}
                <span>{fertilizers.length} {fertilizers.length === 1 ? t("item") : t("items")}</span>
              </h2>
              <input
                type="search"
                className="fz-search"
                aria-label={t("Search fertilizers")}
                placeholder={t("Search fertilizer or size…")}
                value={search}
                onChange={(event) => {
                  setSearch(event.target.value);
                  setSelectedFertilizerId("");
                }}
              />
              {!selecting ? (
                <button
                  type="button"
                  className="fz-edit"
                  disabled={!fertilizers.length || busy}
                  onClick={() => {
                    setMessage(null);
                    setSelecting(true);
                  }}
                >
                  {t("Edit")}
                </button>
              ) : (
                <>
                  {!selectedItem && <span className="fz-hint">{t("Select a fertilizer")}</span>}
                  {selectedItem && isAdmin && (
                    <button type="button" className="fz-update fz-pop-in" disabled={busy} onClick={openEditForm}>
                      {t("Update")}
                    </button>
                  )}
                  {selectedItem && (
                    <button
                      type="button"
                      className="fz-delete fz-pop-in"
                      disabled={busy || (!isAdmin && Boolean(selectedItem.delete_requested_at))}
                      onClick={() => handleDelete(selectedItem)}
                    >
                      {isAdmin ? t("Delete") : t("Request delete")}
                    </button>
                  )}
                  <button type="button" className="fz-cancel" disabled={busy} onClick={stopSelecting}>
                    {t("Cancel")}
                  </button>
                </>
              )}
              <button type="button" className="fz-add" onClick={openAddForm}>
                {t("+ Add / restock")}
              </button>
            </div>

            {shown.length ? (
              sections.map((section) => (
              <div className="fz-section" key={section.key}>
              <header className="fz-section-head">
                <h3>{section.title}</h3>
                <span>{section.subtitle}</span>
              </header>
              <div className="fz-scroll">
                <table className="fz-table">
                  <thead>
                    <tr>
                      {selecting && <th scope="col">{t("Select")}</th>}
                      <th scope="col">{t("Fertilizer")}</th>
                      <th scope="col" className="num">{t("Cost")}</th>
                      <th scope="col" className="num">{t("Sell price")}</th>
                      <th scope="col" className="num">{t("Bought")}</th>
                      <th scope="col" className="num">{t("GST paid")}</th>
                      <th scope="col" className="num">{t("Total cost")}</th>
                      <th scope="col">{t("Stock left")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {section.items.map((item, index) => {
                      const selected = selectedFertilizerId === item.id;
                      const margin = Number(item.sell_price) - Number(item.cost);
                      const left = Number(item.stock_available);
                      const share = Math.min(100, (left / Number(item.quantity_bought)) * 100 || 0);
                      const level = left === 0 ? "out" : share <= 20 ? "low" : "ok";
                      return (
                        <tr
                          key={item.id}
                          className={`${selecting ? "selectable" : ""}${selected ? " selected" : ""}`}
                          style={{ "--i": Math.min(index, 10) }}
                          onClick={
                            selecting
                              ? () => setSelectedFertilizerId(selected ? "" : item.id)
                              : undefined
                          }
                        >
                          {selecting && (
                          <td>
                            <input
                              type="radio"
                              name="selectedFertilizer"
                              aria-label={t("Select {name}, {size}", { name: n(item.fertilizer_name), size: item.package_size })}
                              checked={selected}
                              onClick={(event) => event.stopPropagation()}
                              onChange={() => setSelectedFertilizerId(item.id)}
                            />
                          </td>
                          )}
                          <td>
                            <strong className="fz-name">{item.fertilizer_name}</strong>
                            <span className="fz-size">{item.package_size}</span>
                            <span className="fz-size">{item.company_key ? n(item.company_name || item.company_key) : t("Common stock")}</span>
                            {item.delete_requested_at && (
                              <span className="fz-pending">{t("Delete awaiting approval")}</span>
                            )}
                          </td>
                          <td className="num">{currency(item.cost)}</td>
                          <td className="num">
                            {currency(item.sell_price)}
                            <small className={margin < 0 ? "loss" : "gain"}>
                              {margin < 0 ? "−" : "+"}{currency(Math.abs(margin))} {t("/ unit")}
                            </small>
                          </td>
                          <td className="num">{item.quantity_bought}</td>
                          <td className="num">{currency(item.purchase_gst_total)}</td>
                          <td className="num"><b>{currency(item.purchase_cost_total)}</b></td>
                          <td>
                            <div className={`fz-stock ${level}`}>
                              <span>
                                <b>{left}</b>
                                {level === "out" ? t("Out of stock") : level === "low" ? t("Running low") : t("In stock")}
                              </span>
                              <i style={{ "--w": `${share}%` }} />
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr>
                      {selecting && <td />}
                      <td>{t("Total")}</td>
                      <td />
                      <td />
                      <td className="num">{total("quantity_bought", section.items)}</td>
                      <td className="num">{currency(total("purchase_gst_total", section.items))}</td>
                      <td className="num">{currency(total("purchase_cost_total", section.items))}</td>
                      <td>{t("{count} units", { count: total("stock_available", section.items) })}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
              </div>
              ))
            ) : loadFailed ? null : (
              <p className="directory-empty">
                {fertilizers.length ? t("No fertilizer matches your search.") : t("No fertilizer stock added yet.")}
              </p>
            )}
          </section>

        </>
      )}

      {isAddOpen && (
        <div className="fz-backdrop" role="presentation">
          <section
            className="fz-modal fertilizer-form-card"
            role="dialog"
            aria-modal="true"
            aria-labelledby="add-fertilizer-heading"
          >
            <div className="fz-modal-head">
              <h2 id="add-fertilizer-heading">{editing ? t("Edit fertilizer") : t("Add / restock fertilizer")}</h2>
              <button type="button" onClick={() => setIsAddOpen(false)} disabled={busy} aria-label={t("Close")}>
                ×
              </button>
            </div>
              <Message message={message} />
              <form onSubmit={handleAddStock}>
                <label>
                  {t("Fertilizer name")}
                  <input name="fertilizerName" autoFocus required maxLength="100" defaultValue={editing?.fertilizer_name} />
                </label>
                <label>
                  {t("Company")}
                  <select name="companyKey" required={!editing} defaultValue={editing?.company_key || ""} disabled={Boolean(editing)}>
                    {!editing && <option value="" disabled>{t("Choose a company")}</option>}
                    {!editing && isAdmin && <option value="common">{t("Common stock (any company)")}</option>}
                    {stockCompanies.map((company) => (
                      <option key={company.key} value={company.key}>{n(company.name)}</option>
                    ))}
                  </select>
                </label>
                <div className="fertilizer-package-size">
                  <span className="fertilizer-package-label">{t("Package size")}</span>
                  <div className="fertilizer-package-fields">
                    <label>
                      {t("Amount")}
                      <input
                        name="packageAmount"
                        defaultValue={amount}
                        type="number"
                        min="0.001"
                        step="any"
                        placeholder={t("e.g. 250")}
                        required
                      />
                    </label>
                    <label>
                      {t("Unit")}
                      <select name="packageUnit" defaultValue={unit || "g"} required>
                        <option value="kg">{t("Kilograms (kg)")}</option>
                        <option value="g">{t("Grams (g)")}</option>
                        <option value="L">{t("Liters (L)")}</option>
                        <option value="ml">{t("Milliliters (ml)")}</option>
                      </select>
                    </label>
                  </div>
                </div>
                <div className="fertilizer-price-fields">
                  <label>
                    {t("Cost per unit")}
                    <input name="cost" defaultValue={editing?.cost} type="number" min="0" step="0.01" required />
                  </label>
                  <label>
                    {t("Sell price")}
                    <input name="sellPrice" defaultValue={editing?.sell_price} type="number" min="0" step="0.01" required />
                  </label>
                </div>
                <div className="fertilizer-gst-fields">
                  <label>
                    {t("GST entry")}
                    <select
                      name="gstMode"
                      value={gstMode}
                      onChange={(event) => setGstMode(event.target.value)}
                    >
                      <option value="percentage">{t("GST percentage")}</option>
                      <option value="amount">{t("GST amount paid")}</option>
                    </select>
                  </label>
                  <label>
                    {gstMode === "percentage" ? t("GST (%)") : t("GST amount paid")}
                    <input
                      name="gstValue"
                      defaultValue={editing?.purchase_gst_total}
                      type="number"
                      min="0"
                      max={gstMode === "percentage" ? "100" : undefined}
                      step="0.01"
                      placeholder={gstMode === "percentage" ? t("e.g. 18") : t("e.g. 900")}
                      required
                    />
                  </label>
                </div>
                <label>
                  {t("Quantity bought")}
                  <input name="quantityBought" defaultValue={editing?.quantity_bought} type="number" min="1" step="1" required />
                </label>
                <button className="btn btn-primary" type="submit" disabled={busy}>
                  {busy ? t("Saving…") : editing ? t("Save changes") : t("Add to warehouse")}
                </button>
              </form>
          </section>
        </div>
      )}
    </section>
  );
}
