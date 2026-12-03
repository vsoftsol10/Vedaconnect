import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Ellipsis, Eye, IndianRupee, Loader2, Pencil, Plus, Trash2, Trophy, X } from "lucide-react";
import AdminSidebar from "../../components/admin/AdminSidebar";
import AdminHeader from "../../components/admin/AdminHeader";
import PeriodHubFilter from "../../components/admin/PeriodHubFilter";
import ManualWeeklyAwardModal from "../../components/admin/ManualWeeklyAwardModal";
import { deleteManualWeeklyAward, deleteMemberAwardActivity, getAdminLeaderboard, listAdminMembers } from "../../services/adminService";
import { getHubs } from "../../services/hubService";
import { dateKey, startOfWeek, usePeriodRange } from "../../hooks/usePeriodRange";
import Pagination, { usePagination } from "../../components/ui/Pagination";
import Table, { Cell, HeaderCell } from "../../components/ui/Table";

const formatCurrency = (amount) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(Number(amount || 0));
const formatDate = (value) => new Intl.DateTimeFormat("en-IN", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(value));
const memberActivityIdentity = (entry) => {
  const [, typeFromId, idFromId] = /^(referral|business)-(.+)$/.exec(entry.id || "") || [];
  return {
    type: entry.activityType || typeFromId,
    id: entry.recordId || idFromId,
  };
};

const AwardActivityActionsMenu = ({ row, onView, onEdit, onDelete }) => {
  const [position, setPosition] = useState(null);
  const openMenu = (event) => {
    const bounds = event.currentTarget.getBoundingClientRect();
    setPosition({
      top: Math.max(8, Math.min(bounds.bottom, window.innerHeight - 140)),
      right: Math.max(8, window.innerWidth - bounds.right),
    });
  };
  const choose = (action) => {
    setPosition(null);
    action(row);
  };

  return (
    <>
      <button type="button" aria-label={`Actions for ${row.fullName}`} aria-haspopup="menu" aria-expanded={Boolean(position)} onClick={openMenu} className="rounded-lg p-2 text-gray-600 hover:bg-gray-100 focus:outline-none focus:ring-2 focus:ring-amber-300">
        <Ellipsis className="h-5 w-5" />
      </button>
      {position && createPortal(
        <>
          <button type="button" aria-label="Close actions menu" onClick={() => setPosition(null)} className="fixed inset-0 z-40 cursor-default" />
          <div role="menu" aria-label={`Actions for ${row.fullName}`} style={position} className="fixed z-50 w-36 rounded-xl border border-gray-100 bg-white p-1 text-left shadow-lg">
            <button type="button" role="menuitem" onClick={() => choose(onView)} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-gray-700 hover:bg-gray-50"><Eye className="h-4 w-4" />View</button>
            <button type="button" role="menuitem" onClick={() => choose(onEdit)} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-gray-700 hover:bg-gray-50"><Pencil className="h-4 w-4" />Edit</button>
            <button type="button" role="menuitem" onClick={() => choose(onDelete)} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-red-600 hover:bg-red-50"><Trash2 className="h-4 w-4" />Delete</button>
          </div>
        </>,
        document.body,
      )}
    </>
  );
};

const WeeklyAwardWinnersTable = ({ rows }) => {
  const [page, setPage] = useState(1);
  const [rowsPerPage, setRowsPerPage] = useState(10);
  const visibleRows = usePagination(rows, page, rowsPerPage);
  useEffect(() => setPage(1), [rows, rowsPerPage]);

  return (
    <div className="rounded-2xl border border-gray-100 bg-white p-4 shadow-sm sm:p-6">
      <h2 className="font-bold text-gray-900">Weekly Award Winners</h2>
      <p className="mb-4 mt-1 text-sm text-gray-500">Top Business Giver and Business Achiever for each week in the selected period.</p>
      <Table minWidth="min-w-[720px]">
        <thead><tr><HeaderCell>Week starts</HeaderCell><HeaderCell>Award</HeaderCell><HeaderCell>Winner</HeaderCell><HeaderCell>Hub</HeaderCell><HeaderCell align="right">Winning value</HeaderCell></tr></thead>
        <tbody>
          {rows.length ? visibleRows.map((row) => (
            <tr key={`${row.weekStart}-${row.activityType}-${row.userId}`}>
              <Cell>{formatDate(row.weekStart)}</Cell>
              <Cell><span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${row.activityType === "Business Giver" ? "bg-blue-50 text-blue-700" : "bg-green-50 text-green-700"}`}>{row.activityType}</span></Cell>
              <Cell title={`${row.fullName} ${row.businessName || ""}`}><p className="font-semibold text-gray-900">{row.fullName}</p><p className="text-xs text-gray-400">{row.businessName || "-"}</p></Cell>
              <Cell title={row.hubName}>{row.hubName || "-"}</Cell>
              <Cell align="right"><p className="font-bold text-gray-900">{formatCurrency(row.amount)}</p></Cell>
            </tr>
          )) : <tr><td colSpan={5} className="vc-cell text-center text-gray-400">No weekly award winners in this period.</td></tr>}
        </tbody>
      </Table>
      <Pagination page={page} onPageChange={setPage} rowsPerPage={rowsPerPage} onRowsPerPageChange={(next) => { setRowsPerPage(next); setPage(1); }} total={rows.length} />
    </div>
  );
};

const ActivityEntriesTable = ({ rows, onView, onEdit, onEditMember, onDelete }) => {
  const [page, setPage] = useState(1);
  const [rowsPerPage, setRowsPerPage] = useState(10);
  const visibleRows = usePagination(rows, page, rowsPerPage);
  useEffect(() => setPage(1), [rows, rowsPerPage]);

  return (
    <div className="mb-5 rounded-2xl border border-gray-100 bg-white p-4 shadow-sm sm:p-6">
      <h2 className="font-bold text-gray-900">Award Activity Details</h2>
      <p className="mb-4 mt-1 text-sm text-gray-500">Portal rows show individual referral or business records; admin rows show weekly totals. Entry source identifies where the record was logged. Admin entries replace portal totals for the same member and week in the winners calculation.</p>
      <Table minWidth="min-w-[1080px]">
        <thead><tr><HeaderCell>Member</HeaderCell><HeaderCell>Hub</HeaderCell><HeaderCell>Week starts</HeaderCell><HeaderCell>Logged on</HeaderCell><HeaderCell align="right">Business Giver (₹)</HeaderCell><HeaderCell align="right">Business Achiever (₹)</HeaderCell><HeaderCell>Entry source</HeaderCell><HeaderCell align="right" className="w-20">Actions</HeaderCell></tr></thead>
        <tbody>
          {rows.length ? visibleRows.map((row) => (
            <tr key={row.id}>
              <Cell><p className="font-semibold text-gray-900">{row.fullName}</p><p className="text-xs text-gray-400">{row.businessName || "-"}</p></Cell>
              <Cell>{row.hubName || "-"}</Cell>
              <Cell>{formatDate(row.weekStart)}</Cell>
              <Cell>{formatDate(row.createdAt)}</Cell>
              <Cell align="right"><p className="font-bold text-gray-900">{row.isManual || row.referralAmount ? formatCurrency(row.referralAmount) : "-"}</p></Cell>
              <Cell align="right"><p className="font-bold text-gray-900">{row.isManual || row.businessAmount ? formatCurrency(row.businessAmount) : "-"}</p></Cell>
              <Cell><span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${row.isManual ? "bg-amber-50 text-amber-700" : "bg-gray-100 text-gray-600"}`}>{row.source}</span></Cell>
              <Cell align="right" className="w-20">
                <AwardActivityActionsMenu
                  row={row}
                  onView={onView}
                  onEdit={row.isManual ? onEdit : onEditMember}
                  onDelete={onDelete}
                />
              </Cell>
            </tr>
          )) : <tr><td colSpan={8} className="vc-cell text-center text-gray-400">No award activity found in this period.</td></tr>}
        </tbody>
      </Table>
      <Pagination page={page} onPageChange={setPage} rowsPerPage={rowsPerPage} onRowsPerPageChange={(next) => { setRowsPerPage(next); setPage(1); }} total={rows.length} />
    </div>
  );
};

const getEntryWeekStart = (periodState) => {
  const start = new Date(periodState.range.start);
  let saturday = startOfWeek(start);
  if (saturday < start) {
    saturday.setDate(saturday.getDate() + 7);
  }
  return dateKey(saturday);
};

const AdminLeaderboard = () => {
  const periodState = usePeriodRange();
  const [hub, setHub] = useState("all");
  const [hubs, setHubs] = useState([]);
  const [isLoadingHubs, setIsLoadingHubs] = useState(true);
  const [hubError, setHubError] = useState("");
  const [members, setMembers] = useState([]);
  const [membersLoaded, setMembersLoaded] = useState(false);
  const [isLoadingMembers, setIsLoadingMembers] = useState(false);
  const [leaderboard, setLeaderboard] = useState({ winners: [], activityEntries: [] });
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [manualEntryOpen, setManualEntryOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState(null);
  const [viewingEntry, setViewingEntry] = useState(null);

  const load = useCallback(async ({ silent = false } = {}) => {
    if (!silent) setIsLoading(true);
    setError("");
    try {
      const leaderboardData = await getAdminLeaderboard({ period: periodState.period, value: periodState.range.value, hub });
      setLeaderboard(leaderboardData);
    } catch (err) {
      setError(err.message);
    } finally {
      if (!silent) setIsLoading(false);
    }
  }, [periodState.period, periodState.range.value, hub]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    const refresh = () => { if (!document.hidden) load({ silent: true }); };
    const timer = window.setInterval(refresh, 10000);
    window.addEventListener("focus", refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
    };
  }, [load]);
  useEffect(() => {
    getHubs()
      .then(setHubs)
      .catch((err) => setHubError(err?.response?.data?.message || err.message || "Could not load hubs."))
      .finally(() => setIsLoadingHubs(false));
  }, []);

  const lifetimeBusinessTotals = leaderboard.lifetimeBusinessTotals;
  const hasLifetimeBusinessTotals = Boolean(
    lifetimeBusinessTotals &&
    Number.isFinite(Number(lifetimeBusinessTotals.totalBusinessGiven)) &&
    Number.isFinite(Number(lifetimeBusinessTotals.totalBusinessAchieved))
  );
  const totalBusinessGiven = Number(lifetimeBusinessTotals?.totalBusinessGiven || 0);
  const totalBusinessAchieved = Number(lifetimeBusinessTotals?.totalBusinessAchieved || 0);

  const ensureMembersLoaded = async () => {
    if (!membersLoaded) {
      setIsLoadingMembers(true);
      try {
        setMembers(await listAdminMembers());
        setMembersLoaded(true);
      } catch (err) {
        setError(err?.response?.data?.message || err.message || "Could not load members.");
        return false;
      } finally {
        setIsLoadingMembers(false);
      }
    }
    return true;
  };

  const openManualEntry = async (entry = null) => {
    if (!await ensureMembersLoaded()) return;
    setEditingEntry(entry);
    setManualEntryOpen(true);
  };

  const saveEntry = (savedEntry) => {
    setManualEntryOpen(false);
    setEditingEntry(null);
    const date = new Date(`${savedEntry.weekStart}T00:00:00`);
    const isVisibleInPeriod = date >= periodState.range.start && date < periodState.range.end;
    const isVisibleInHub = hub === "all" || hub === savedEntry.hubId;
    if (!isVisibleInHub) setHub(savedEntry.hubId);
    if (!isVisibleInPeriod) periodState.goToDate(date);
    if (isVisibleInHub && isVisibleInPeriod) load();
  };

  const removeEntry = async (entry) => {
    if (!window.confirm(`Delete the manual award entry for ${entry.fullName}?`)) return;
    setError("");
    try {
      await deleteManualWeeklyAward(entry.id);
      await load();
    } catch (err) {
      setError(err?.response?.data?.message || err.message || "Could not delete the award entry.");
    }
  };

  const removeMemberEntry = async (entry) => {
    if (!window.confirm(`Delete this member-entered award activity for ${entry.fullName}?`)) return;
    const identity = memberActivityIdentity(entry);
    if (!identity.type || !identity.id) {
      setError("Could not identify this member-entered activity. Refresh the page and try again.");
      return;
    }
    setError("");
    try {
      await deleteMemberAwardActivity(identity.type, identity.id);
      await load();
    } catch (err) {
      setError(err?.response?.data?.message || err.message || "Could not delete the member-entered award activity.");
    }
  };

  return (
    <div className="flex min-h-screen bg-stone-50">
      <AdminSidebar />
      <div className="min-w-0 flex-1">
        <AdminHeader title="Awards & Leaderboard" />
        <main className="px-4 py-6 sm:px-6 md:p-8">
          <div className="mb-6">
            <div>
              <div className="flex items-center gap-2"><Trophy className="h-6 w-6 text-amber-500" /><h1 className="text-2xl font-bold text-gray-900">Awards & Leaderboard</h1></div>
              <p className="mt-1 text-gray-500">Recognize member achievement through referrals and business growth.</p>
            </div>
            <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
              <div className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">
                <span className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-600"><IndianRupee className="h-5 w-5" /></span>
                <p className="text-2xl font-bold text-gray-900">{hasLifetimeBusinessTotals ? formatCurrency(totalBusinessGiven) : "—"}</p>
                <p className="mt-1 text-sm font-medium text-gray-700">Total Business Given</p>
                <p className="mt-0.5 text-xs text-gray-400">All recorded activity, from the beginning</p>
              </div>
              <div className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">
                <span className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-green-50 text-green-600"><IndianRupee className="h-5 w-5" /></span>
                <p className="text-2xl font-bold text-gray-900">{hasLifetimeBusinessTotals ? formatCurrency(totalBusinessAchieved) : "—"}</p>
                <p className="mt-1 text-sm font-medium text-gray-700">Total Business Achieved</p>
                <p className="mt-0.5 text-xs text-gray-400">All recorded activity, from the beginning</p>
              </div>
              <div className="rounded-2xl border border-amber-100 bg-amber-50/60 p-5 shadow-sm sm:col-span-2 xl:col-span-1">
                <span className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-amber-100 text-amber-700"><IndianRupee className="h-5 w-5" /></span>
                <p className="text-2xl font-bold text-gray-900">{hasLifetimeBusinessTotals ? formatCurrency(totalBusinessGiven + totalBusinessAchieved) : "—"}</p>
                <p className="mt-1 text-sm font-medium text-gray-700">Total = Business Giver + Achiever</p>
                <p className="mt-0.5 text-xs text-gray-500">Combined lifetime value</p>
              </div>
            </div>
            {!hasLifetimeBusinessTotals && !isLoading && <p role="status" className="mt-3 text-sm text-amber-800">The API response is missing lifetime totals. Deploy the latest backend code to the API used by this page.</p>}
            <div className="mt-5 flex flex-col gap-3">
              <PeriodHubFilter periodState={periodState} hub={hub} onHubChange={setHub} hubs={hubs} />
              <button type="button" onClick={() => openManualEntry()} disabled={isLoadingHubs || isLoadingMembers || Boolean(hubError)} className="inline-flex min-h-11 self-start items-center justify-center gap-2 rounded-xl bg-amber-400 px-4 text-sm font-semibold text-gray-900 hover:bg-amber-300 disabled:cursor-wait disabled:opacity-60">
                {isLoadingMembers || isLoadingHubs ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />} {isLoadingMembers ? "Loading members…" : isLoadingHubs ? "Loading hubs…" : "Manual weekly entry"}
              </button>
            </div>
          </div>
          {error && <div className="mb-5 rounded-xl border border-red-100 bg-red-50 px-5 py-4 text-sm text-red-600">{error}</div>}
          {hubError && <div className="mb-5 rounded-xl border border-red-100 bg-red-50 px-5 py-4 text-sm text-red-600">{hubError}</div>}
          {isLoading ? <div className="flex items-center gap-2 text-gray-500"><Loader2 className="h-5 w-5 animate-spin" />Loading awards</div> : (
            <>
              <ActivityEntriesTable
                rows={leaderboard.activityEntries || []}
                onView={setViewingEntry}
                onEdit={(entry) => openManualEntry(entry)}
                onEditMember={async (entry) => {
                  if (!await ensureMembersLoaded()) return;
                  const identity = memberActivityIdentity(entry);
                  if (!identity.type || !identity.id) {
                    setError("Could not identify this member-entered activity. Refresh the page and try again.");
                    return;
                  }
                  setEditingEntry({
                    hubId: entry.hubId || "",
                    userId: entry.userId || "",
                    weekStart: entry.weekStart,
                    referralAmount: entry.referralAmount,
                    businessAmount: entry.businessAmount,
                    activityType: identity.type,
                    recordId: identity.id,
                    isMemberActivity: true,
                  });
                  setManualEntryOpen(true);
                }}
                onDelete={(entry) => entry.isManual ? removeEntry(entry) : removeMemberEntry(entry)}
              />
              <WeeklyAwardWinnersTable rows={leaderboard.winners || []} />
            </>
          )}
        </main>
      </div>
      <ManualWeeklyAwardModal
        isOpen={manualEntryOpen}
        onClose={() => { setManualEntryOpen(false); setEditingEntry(null); }}
        onSaved={saveEntry}
        members={members}
        hubs={hubs}
        weekStart={getEntryWeekStart(periodState)}
        entry={editingEntry}
      />
      {viewingEntry && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setViewingEntry(null); }}>
          <section role="dialog" aria-modal="true" aria-labelledby="award-entry-title" className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <div className="mb-5 flex items-start justify-between gap-4">
              <div><h2 id="award-entry-title" className="text-lg font-bold text-gray-900">{viewingEntry.isManual ? "Manual award entry" : "Member award activity"}</h2><p className="mt-1 text-sm text-gray-500">{viewingEntry.fullName}</p></div>
              <button type="button" onClick={() => setViewingEntry(null)} aria-label="Close" className="rounded-lg p-1 text-gray-400 hover:bg-gray-100"><X className="h-5 w-5" /></button>
            </div>
            <dl className="space-y-3 text-sm">
              <div className="flex justify-between gap-4"><dt className="text-gray-500">Business</dt><dd className="text-right font-medium text-gray-900">{viewingEntry.businessName || "-"}</dd></div>
              <div className="flex justify-between gap-4"><dt className="text-gray-500">Hub</dt><dd className="text-right font-medium text-gray-900">{viewingEntry.hubName || "-"}</dd></div>
              <div className="flex justify-between gap-4"><dt className="text-gray-500">Week starts</dt><dd className="text-right font-medium text-gray-900">{formatDate(viewingEntry.weekStart)}</dd></div>
              {viewingEntry.isManual ? (
                <>
                  <div className="flex justify-between gap-4"><dt className="text-gray-500">Business Giver</dt><dd className="text-right font-medium text-gray-900">{formatCurrency(viewingEntry.referralAmount)}</dd></div>
                  <div className="flex justify-between gap-4"><dt className="text-gray-500">Business Achiever</dt><dd className="text-right font-medium text-gray-900">{formatCurrency(viewingEntry.businessAmount)}</dd></div>
                </>
              ) : (
                <div className="flex justify-between gap-4"><dt className="text-gray-500">{viewingEntry.activityType === "referral" ? "Business Giver" : "Business Achiever"}</dt><dd className="text-right font-medium text-gray-900">{formatCurrency(viewingEntry.activityType === "referral" ? viewingEntry.referralAmount : viewingEntry.businessAmount)}</dd></div>
              )}
            </dl>
          </section>
        </div>
      )}
    </div>
  );
};

export default AdminLeaderboard;
