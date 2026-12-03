import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Users, Building2, Calendar, IndianRupee, TrendingUp } from "lucide-react";
import AdminSidebar from "../../components/admin/AdminSidebar";
import AdminHeader from "../../components/admin/AdminHeader";
import { getAdminDashboard, getUpcomingBirthdays } from "../../services/adminService";
import Table, { Cell, HeaderCell } from "../../components/ui/Table";
import { Avatar } from "../../components/ui/Avatar";
import Pagination, { usePagination } from "../../components/ui/Pagination";

const StatCard = ({ icon: Icon, iconBg, value, label, trend }) => (
  <div className="bg-white border border-gray-100 rounded-2xl p-6 shadow-sm">
    <div className="flex items-center justify-between mb-4">
      <span className={`h-11 w-11 rounded-xl flex items-center justify-center ${iconBg}`}>
        <Icon className="h-5 w-5" />
      </span>
      <TrendingUp className="h-4 w-4 text-green-500" />
    </div>
    <p className="text-2xl font-bold text-gray-900">{value}</p>
    <p className="text-sm font-medium text-gray-700 mt-1">{label}</p>
    {trend && <p className="text-xs text-gray-400 mt-0.5">{trend}</p>}
  </div>
);

const AdminDashboard = () => {
  const [data, setData] = useState(null);
  const [dashboardLoading, setDashboardLoading] = useState(true);
  const [dashboardError, setDashboardError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [recentPage, setRecentPage] = useState(1);
  const [recentRows, setRecentRows] = useState(10);
  const [hubPage, setHubPage] = useState(1);
  const [hubRows, setHubRows] = useState(10);
  const [registrationPage, setRegistrationPage] = useState(1);
  const [registrationRows, setRegistrationRows] = useState(10);
  const [birthdays, setBirthdays] = useState([]);

  useEffect(() => {
    let active = true;
    const refreshDashboard = () => {
      if (document.hidden) return;
      getAdminDashboard()
        .then((dashboard) => {
          if (!active) return;
          setData(dashboard);
          setDashboardError("");
        })
        .catch((error) => {
          if (active) setDashboardError(error.message || "Could not load dashboard data.");
        })
        .finally(() => { if (active) setDashboardLoading(false); });
    };
    refreshDashboard();
    const timer = window.setInterval(refreshDashboard, 10000);
    window.addEventListener("focus", refreshDashboard);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener("focus", refreshDashboard);
    };
  }, [reloadKey]);
  useEffect(() => { getUpcomingBirthdays().then(setBirthdays).catch(() => {}); }, []);

  const visibleRecent = usePagination(data?.recentMembers || [], recentPage, recentRows);
  const visibleHubs = usePagination(data?.membersByHub || [], hubPage, hubRows);
  const visibleRegistrations = usePagination(data?.eventRegistrations || [], registrationPage, registrationRows);

  if (!data) {
    return (
      <div className="flex min-h-screen bg-stone-50">
        <AdminSidebar />
        <div className="min-w-0 flex-1">
          <AdminHeader />
          <main className="px-4 py-6 sm:px-6 md:p-8">
            <h2 className="mb-1 text-2xl font-bold text-gray-900">Dashboard</h2>
            {dashboardError ? (
              <div role="alert" className="mt-5 rounded-xl border border-red-100 bg-red-50 px-5 py-4 text-sm text-red-700">
                <p>{dashboardError}</p>
                <button type="button" onClick={() => { setDashboardLoading(true); setDashboardError(""); setReloadKey((key) => key + 1); }} className="mt-3 font-semibold underline">Try again</button>
              </div>
            ) : (
              <p role="status" className="mt-5 text-gray-500">{dashboardLoading ? "Loading dashboard…" : "Dashboard data is not available."}</p>
            )}
          </main>
        </div>
      </div>
    );
  }

  const { stats, membersByHub, recentMembers, eventRegistrations } = data;

  return (
    <div className="flex min-h-screen bg-stone-50">
      <AdminSidebar />
      <div className="min-w-0 flex-1">
        <AdminHeader />
        <main className="px-4 py-6 sm:px-6 md:p-8">
          <h2 className="text-2xl font-bold text-gray-900 mb-1">Dashboard</h2>
          <p className="text-gray-500 mb-6">Community overview at a glance.</p>
          {dashboardError && <p role="status" className="mb-5 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800">Could not refresh dashboard data: {dashboardError}</p>}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 mb-8">
            <StatCard icon={Users} iconBg="bg-amber-50 text-amber-600" value={stats.totalMembers} label="Total Members" />
            <StatCard icon={Building2} iconBg="bg-green-50 text-green-600" value={stats.totalHubs} label="Total Hubs" trend="Active hubs" />
            <StatCard icon={Calendar} iconBg="bg-blue-50 text-blue-600" value={stats.upcomingEvents} label="Upcoming Events" />
            <StatCard icon={IndianRupee} iconBg="bg-amber-50 text-amber-600" value={`₹${stats.totalRevenue.toLocaleString("en-IN")}`} label="Total Revenue" />
            <StatCard icon={IndianRupee} iconBg="bg-blue-50 text-blue-600" value={`₹${Number(stats.totalBusinessGiven || 0).toLocaleString("en-IN")}`} label="Total Business Given" trend="Business Giver activity" />
            <StatCard icon={IndianRupee} iconBg="bg-green-50 text-green-600" value={`₹${Number(stats.totalBusinessAchieved || 0).toLocaleString("en-IN")}`} label="Total Business Achieved" trend="Business Achiever activity" />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-6">
            <div className="overflow-hidden bg-white border border-gray-100 rounded-2xl shadow-sm">
              <h3 className="px-4 pt-4 font-bold text-gray-900 mb-1 sm:px-6 sm:pt-6">Members by Hub</h3>
              <p className="px-4 text-sm text-gray-400 mb-4 sm:px-6">Distribution across active hubs</p>
              <Table><thead><tr><HeaderCell>Hub</HeaderCell><HeaderCell align="right">Members</HeaderCell></tr></thead><tbody>{visibleHubs.map(({ hub, count }) => <tr key={hub}><Cell title={hub}>{hub}</Cell><Cell align="right"><span className="font-bold text-gray-900">{count}</span></Cell></tr>)}</tbody></Table>
              <Pagination page={hubPage} onPageChange={setHubPage} rowsPerPage={hubRows} onRowsPerPageChange={(value) => { setHubRows(value); setHubPage(1); }} total={membersByHub.length} />
            </div>

            <div className="overflow-x-auto rounded-2xl border border-gray-100 bg-white p-4 shadow-sm sm:p-6">
              <h3 className="font-bold text-gray-900 mb-4">Recently Joined Members</h3>
              <Table minWidth="min-w-[640px]"><thead><tr><HeaderCell>Member</HeaderCell><HeaderCell>Business</HeaderCell><HeaderCell>Hub</HeaderCell><HeaderCell align="center">Joined</HeaderCell></tr></thead><tbody>{visibleRecent.map((m) => <tr key={m.userId}><Cell title={m.fullName}><div className="flex items-center gap-2"><Avatar name={m.fullName} src={m.profilePhoto} className="h-8 w-8" /><span className="font-medium text-gray-900">{m.fullName}</span></div></Cell><Cell title={m.businessName}>{m.businessName || "-"}</Cell><Cell title={m.hub}>{m.hub || "-"}</Cell><Cell align="center">{new Date(m.joinedAt).toLocaleDateString("en-IN")}</Cell></tr>)}</tbody></Table>
              <Pagination page={recentPage} onPageChange={setRecentPage} rowsPerPage={recentRows} onRowsPerPageChange={(value) => { setRecentRows(value); setRecentPage(1); }} total={recentMembers.length} />
            </div>
          </div>

          <div className="mb-6 rounded-2xl border border-gray-100 bg-white p-4 shadow-sm sm:p-6"><h3 className="font-bold text-gray-900">Upcoming Birthdays</h3><p className="mb-4 text-sm text-gray-400">Members celebrating in the next 30 days</p><div className="space-y-2">{birthdays.length ? birthdays.map((birthday) => <Link key={birthday.userId} to={`/admin/members/${birthday.userId}`} className="flex items-center justify-between rounded-xl bg-amber-50/50 px-3 py-2 text-sm hover:bg-amber-50"><span className="font-medium text-gray-900">{birthday.fullName} <span className="font-normal text-gray-500">· {birthday.hub}</span></span><span className="text-amber-800">{new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(Date.UTC(2000, birthday.birthMonth - 1, birthday.birthDay)))} · {birthday.daysLeft === 0 ? "Today" : `${birthday.daysLeft}d`}</span></Link>) : <p className="text-sm text-gray-400">No upcoming birthdays.</p>}</div></div>

          <div className="overflow-x-auto rounded-2xl border border-gray-100 bg-white p-4 shadow-sm sm:p-6">
            <h3 className="font-bold text-gray-900 mb-1">Event Registrations</h3>
            <p className="text-sm text-gray-400 mb-4">Upcoming events and registration counts</p>
            <Table minWidth="min-w-[720px]">
              <thead>
                <tr className="text-left text-xs text-gray-400 uppercase">
                  <th className="pb-2">Event</th>
                  <th className="pb-2">Date</th>
                  <th className="pb-2">Hub</th>
                  <th className="pb-2">Registered Members</th>
                </tr>
              </thead>
              <tbody>
                {visibleRegistrations.map((e) => (
                  <tr key={e.id} className="border-t border-gray-50">
                    <td className="py-3 font-medium text-gray-900">{e.title}</td>
                    <td className="py-3 text-gray-600">{new Date(e.date).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}</td>
                    <td className="py-3 text-gray-600">{e.location}</td>
                    <td className="py-3 font-semibold text-gray-900">{e.registeredCount}</td>
                  </tr>
                ))}
              </tbody>
            </Table>
            <Pagination page={registrationPage} onPageChange={setRegistrationPage} rowsPerPage={registrationRows} onRowsPerPageChange={(value) => { setRegistrationRows(value); setRegistrationPage(1); }} total={eventRegistrations.length} />
          </div>
        </main>
      </div>
    </div>
  );
};

export default AdminDashboard;
