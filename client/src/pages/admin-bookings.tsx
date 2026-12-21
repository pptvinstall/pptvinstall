import { Link } from "wouter";
import { blockLabel, needsSecondInstaller, savedBlockMinutes } from "@shared/schedule";
import { useEffect, useRef, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Calendar } from "@/components/ui/calendar";
import { CalendarIcon, Clock, Search, ShieldAlert, Trash2, Edit, TrendingUp, Users, Inbox, X, ChevronDown } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { NEVER_HAPPENED_REASON } from "@shared/booking-status";
import { notificationRetryAllowed, type NotificationDelivery } from "@shared/booking-notifications";
import {
  bookingDateLabel, bookingEstimate, bookingServiceLabel,
  bookingMatchesFilter,
  bookingSortTime,
  getBookingBucket,
  googleCalendarDraftUrl,
  observeBookingIds,
  summarizeBookingDashboard,
  type BookingFilter,
} from "@/lib/booking-dashboard";

const ADMIN_TOKEN_SESSION_KEY = "admin_api_token";

function formatPhoneNumber(value?: string | null) {
  const digits = String(value || "").replace(/\D/g, "");
  const tenDigits = digits.length === 11 && digits.startsWith("1") ? digits.slice(1) : digits;
  if (tenDigits.length !== 10) return value || "No phone";
  return `(${tenDigits.slice(0, 3)}) ${tenDigits.slice(3, 6)}-${tenDigits.slice(6)}`;
}

function formatBirthday(value?: string | null) {
  if (!value) return "Not provided";
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const date = match
    ? new Date(2026, Number(match[2]) - 1, Number(match[3]))
    : new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return format(date, "MMM d");
}

function formatCrmDate(value?: string | null) {
  if (!value) return "None yet";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return format(date, "MMM d, yyyy");
}

function formatStatus(value?: string | null) {
  if (!value) return "Unknown";
  return value
    .split("_")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

export default function AdminBookings() {
  const [adminToken, setAdminToken] = useState(() => sessionStorage.getItem(ADMIN_TOKEN_SESSION_KEY) || "");
  const [isAuthenticated, setIsAuthenticated] = useState(() => Boolean(sessionStorage.getItem(ADMIN_TOKEN_SESSION_KEY)));
  const [passcode, setPasscode] = useState("");

  function unlockDashboard() {
    const token = passcode.trim();
    if (!token) return;
    sessionStorage.setItem(ADMIN_TOKEN_SESSION_KEY, token);
    setAdminToken(token);
    setIsAuthenticated(true);
  }

  if (!isAuthenticated) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-900">
        <Card className="w-full max-w-md bg-slate-800 border-slate-700">
          <div className="p-6 text-center space-y-4">
            <div className="mx-auto bg-slate-700 p-3 rounded-full w-fit mb-4">
               <ShieldAlert className="h-8 w-8 text-blue-400" />
            </div>
            <h2 className="text-xl font-bold text-white">Owner Login</h2>
            <Input 
              type="password" 
              placeholder="Enter Access Code" 
              className="bg-slate-900 border-slate-600 text-white"
              value={passcode}
              onChange={(e) => setPasscode(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && unlockDashboard()}
            />
            <Button className="w-full bg-blue-600 hover:bg-blue-500" onClick={unlockDashboard}>
              Unlock Dashboard
            </Button>
          </div>
        </Card>
      </div>
    );
  }

  return <DashboardContent adminToken={adminToken} />;
}

function DashboardContent({ adminToken }: { adminToken: string }) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [bookingFilter, setBookingFilter] = useState<BookingFilter>("actionable");
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const interval = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(interval);
  }, []);
  const [rescheduleBooking, setRescheduleBooking] = useState<any>(null);
  const [checkingEmail, setCheckingEmail] = useState(false);
  const [emailDiagnostic, setEmailDiagnostic] = useState("");

  async function adminRequest(method: string, url: string, data?: unknown) {
    const headers: Record<string, string> = { "x-admin-token": adminToken };
    let body: string | undefined;
    if (data !== undefined) {
      headers["Content-Type"] = "application/json";
      body = JSON.stringify(data);
    }

    const response = await fetch(url, { method, headers, body, credentials: "include" });
    if (!response.ok) {
      const payload = await response.json().catch(() => null);
      throw new Error(payload?.message || response.statusText);
    }
    return response;
  }

  async function checkEmailLogin() {
    setCheckingEmail(true);
    try {
      const response = await adminRequest("GET", "/api/admin/email-diagnostic");
      const data = (await response.json()) as { status?: string };
      const messages: Record<string, string> = {
        connected: "Email is working. (This check doesn't send anything.)",
        not_configured: "Email isn't set up. The website doesn't have your Gmail login.",
        authentication_failed: "Gmail rejected the website's password. It needs a new Gmail app password.",
        connection_failed: "Couldn't reach Gmail right now. Try again in a few minutes.",
        suppressed: "Email sending is switched off on this copy of the site.",
      };
      const message = messages[data.status || ""] || "Couldn't check email right now.";
      setEmailDiagnostic(message);
      toast({
        title: data.status === "connected" ? "Email is working" : "Email needs attention",
        description: message,
        variant: data.status === "connected" ? "default" : "destructive",
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Couldn't check email right now.";
      setEmailDiagnostic(message);
      toast({ title: "Couldn't check email", description: message, variant: "destructive" });
    } finally {
      setCheckingEmail(false);
    }
  }


  const { data: bookings = [], isLoading: bookingsLoading, isError: bookingsError, dataUpdatedAt: bookingsUpdatedAt, isFetching: bookingsFetching, refetch: refreshBookings } = useQuery({
    queryKey: ["/api/admin/bookings"],
    refetchInterval: 30_000,
    refetchOnWindowFocus: true,
    queryFn: async () => {
      const res = await adminRequest("GET", "/api/admin/bookings");
      return res.json();
    },
  });

  // Alert only on newly observed booking IDs after the first successful load.
  // This is an open-dashboard fallback, not a background notification service.
  const seenBookingIds = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (!bookingsUpdatedAt || bookingsError || !Array.isArray(bookings)) return;
    const { seen, added } = observeBookingIds(seenBookingIds.current, bookings);
    seenBookingIds.current = seen;
    if (added.length) {
      toast({ title: added.length === 1 ? "New website booking" : "New website bookings",
        description: added.map(id => "#" + id).join(", ") + " — review the request and contact the customer." });
    }
  }, [bookings, bookingsUpdatedAt, bookingsError, toast]);

  const { data: customerResponse = { customers: [] } } = useQuery({
    queryKey: ["/api/admin/customers"],
    queryFn: async () => {
      const res = await adminRequest("GET", "/api/admin/customers");
      return res.json();
    },
  });

  const notificationQuery = useQuery<{ deliveries: NotificationDelivery[] }>({
    queryKey: ["/api/admin/booking-notifications"],
    refetchInterval: 30_000,
    refetchOnWindowFocus: true,
    retry: false,
    queryFn: async () => (await adminRequest("GET", "/api/admin/booking-notifications")).json(),
  });
  const retryNotification = useMutation({
    retry: false,
    mutationFn: async (delivery: NotificationDelivery) => {
      return (await adminRequest("POST", `/api/admin/bookings/${delivery.bookingId}/notifications/retry`, {
        channel: delivery.channel, expectedAttempt: delivery.attempts, confirmSend: true,
      })).json();
    },
    onSuccess: () => toast({ title: "Email resent", description: "Gmail accepted it. It usually arrives within a minute, but that isn't guaranteed." }),
    onError: (error) => toast({ title: "Couldn't resend", description: error instanceof Error ? error.message : "Refresh the page and check your Sent folder.", variant: "destructive" }),
    onSettled: () => { queryClient.invalidateQueries({ queryKey: ["/api/admin/booking-notifications"] }); },
  });

  const rescheduleMutation = useMutation({
    mutationFn: async ({ id, date, time }: { id: number, date: string, time: string }) => {
      await adminRequest("POST", `/api/admin/bookings/${id}/reschedule`, { date, time });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/bookings"] });
      toast({ title: "Appointment updated", description: "We tried to email the customer. Text them if it matters." });
      setRescheduleBooking(null);
    },
    onError: (error) => {
      toast({
        title: "Could not move appointment",
        description: error instanceof Error ? error.message : "Nothing was changed. Please try again.",
        variant: "destructive",
      });
    }
  });

  const statusMutation = useMutation({
    mutationFn: async ({ id, status }: { id: number; status: "completed" | "active" }) => {
      await adminRequest("POST", `/api/admin/bookings/${id}/status`, { status });
    },
    onSuccess: (_response, variables) => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/bookings"] });
      toast({
        title: variables.status === "completed" ? "Work marked completed" : "Booking reopened",
        description: "Payment isn't recorded here, and the customer wasn't messaged.",
      });
    },
    onError: (error) => toast({
      title: "Could not update job",
      description: error instanceof Error ? error.message : "Please try again.",
      variant: "destructive",
    }),
  });

  const cancelMutation = useMutation({
    mutationFn: async (id: number) => {
      await adminRequest("POST", `/api/admin/bookings/${id}/cancel`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/bookings"] });
      toast({ title: "Booking cancelled", description: "We tried to email the customer. Text them if it matters." });
    },
    onError: (error) => toast({
      title: "Couldn't cancel",
      description: error instanceof Error ? error.message : "Please try again.",
      variant: "destructive",
    }),
  });

  const neverHappenedMutation = useMutation({
    mutationFn: async (id: number) => {
      await adminRequest("POST", `/api/admin/bookings/${id}/never-happened`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/bookings"] });
      toast({ title: "Booking closed", description: "It's under Cancelled now. The customer wasn't messaged." });
    },
    onError: (error) => toast({
      title: "Couldn't close booking",
      description: error instanceof Error ? error.message : "Please try again.",
      variant: "destructive",
    }),
  });

  // Do not call a past, uncompleted booking "revenue" or silently hide it.
  // Older cancelled and test entries remain accessible under History.
  const safeBookings = Array.isArray(bookings) ? bookings.filter(b => b && typeof b === "object") : [];
  const summary = summarizeBookingDashboard(safeBookings, now);
  const normalizedSearch = search.trim().toLowerCase();
  const filteredBookings = safeBookings
    .filter((booking: any) => {
      const isMatch = [booking.name, booking.email, booking.phone, String(booking.id), "#" + booking.id]
        .some((value) => String(value || "").toLowerCase().includes(normalizedSearch));
      // When searching, check all history instead of hiding an old customer.
      const chosen = normalizedSearch ? "all" : bookingFilter;
      return isMatch && bookingMatchesFilter(getBookingBucket(booking, now), chosen);
    })
    .sort((a: any, b: any) => {
      const rank: Record<string, number> = { upcoming: 0, in_progress: 1, past_due: 2, needs_review: 3, completed: 4, cancelled: 5 };
      const bucketA = getBookingBucket(a, now);
      const bucketB = getBookingBucket(b, now);
      if (rank[bucketA] !== rank[bucketB]) return rank[bucketA] - rank[bucketB];
      const timestampA = bookingSortTime(a);
      const timestampB = bookingSortTime(b);
      if (bucketA === "upcoming" || bucketA === "in_progress") return timestampA - timestampB;
      return timestampB - timestampA;
    });
  const safeCustomers = Array.isArray(customerResponse.customers) ? customerResponse.customers : [];
  const crmStats = {
    total: safeCustomers.length,
    emailOptIns: safeCustomers.filter((customer: any) => customer.emailMarketingOptIn).length,
    transactionalSmsOptIns: safeCustomers.filter((customer: any) => customer.transactionalSmsOptIn).length,
    smsOptIns: safeCustomers.filter((customer: any) => customer.smsMarketingOptIn).length,
    birthdayOptIns: safeCustomers.filter((customer: any) => customer.birthdayPromoOptIn).length,
  };

  return (
    <div className="min-h-screen bg-slate-50 p-6 md:p-12 relative">
       <div className="max-w-6xl mx-auto space-y-8">
         <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
           <div>
             <h1 className="text-3xl font-bold text-slate-900">Bookings</h1>
             <p className="text-slate-500">Your jobs, money and customer messages in one place.</p>
           </div>
           <div className="flex flex-col gap-2">
             <Button variant="outline" disabled={checkingEmail} onClick={checkEmailLogin}>
               {checkingEmail ? "Checking email…" : "Check email"}
             </Button>
             {emailDiagnostic ? <p role="status" className="max-w-md text-xs text-slate-700">{emailDiagnostic}</p> : null}
             <div className="flex flex-wrap gap-2">
               <Card className="p-4 flex items-center gap-3 border-blue-100 bg-blue-50">
                 <div className="p-2 bg-blue-100 rounded-full text-blue-600"><TrendingUp className="h-5 w-5"/></div>
                 <div>
                   <div className="text-xs text-slate-500 font-bold uppercase">Upcoming jobs value</div>
                   <div className="text-lg font-black text-slate-900">{bookingsUpdatedAt ? "$" + summary.upcomingEstimate.toFixed(2) : "—"}</div>
                   <p className="text-xs text-slate-500">Not paid yet</p>
                 </div>
               </Card>
               <Card className="p-4 flex items-center gap-3 border-slate-200">
                 <div className="p-2 bg-slate-100 rounded-full text-slate-600"><Users className="h-5 w-5"/></div>
                 <div>
                   <div className="text-xs text-slate-500 font-bold uppercase">Upcoming jobs</div>
                   <div className="text-lg font-black text-slate-900">{bookingsUpdatedAt ? summary.upcomingJobs : "—"}</div>
                 </div>
               </Card>
               <Card className="p-4 flex items-center gap-3 border-amber-200 bg-amber-50">
                 <div>
                   <div className="text-xs text-slate-600 font-bold uppercase">Needs follow-up</div>
                   <div className="text-lg font-black text-slate-900">{bookingsUpdatedAt ? summary.followUpsNeeded : "—"}</div>
                 </div>
               </Card>
             </div>
           </div>
         </div>

         <Button asChild className="h-12 w-full text-base"><Link href="/admin/today">My Day: jobs, directions, get paid</Link></Button>

         <div className="space-y-3">
           {notificationQuery.isError ? (
             <div role="status" className="rounded-lg border border-slate-200 bg-white p-3 text-sm text-slate-700">
               <p><strong>Email history is unavailable.</strong> Your bookings are saved. Check your inbox before sending another copy.</p>
               <details className="mt-1 text-xs text-slate-500">
                 <summary className="cursor-pointer">Advanced Details</summary>
                 <p className="mt-1">The email history request failed. Refresh to check again. A connection problem, expired access or missing tracking table can cause this.</p>
               </details>
             </div>
           ) : null}
           <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-white px-4 py-3 text-sm">
             <div role="status" className={bookingsError ? "text-red-700" : "text-slate-600"}>
               {bookingsError ? "Can't load new bookings right now. This list may be out of date. Tap Refresh before you schedule anything."
                 : bookingsLoading ? "Loading bookings…"
                 : bookingsUpdatedAt ? "Updated " + new Date(bookingsUpdatedAt).toLocaleTimeString() + " · checks for new bookings every 30 seconds"
                 : "Checking for bookings…"}
             </div>
             <Button size="sm" variant="outline" disabled={bookingsFetching} onClick={() => { void refreshBookings(); void notificationQuery.refetch(); }}>
               {bookingsFetching ? "Refreshing..." : "Refresh"}
             </Button>
           </div>
           <div className="relative">
             <Search className="absolute left-3 top-3 h-4 w-4 text-slate-400" />
             <Input
               placeholder="Search name, phone or booking #"
               className="pl-9 bg-white shadow-sm border-slate-200"
               value={search}
               onChange={(e) => setSearch(e.target.value)}
             />
           </div>
           <div className="flex flex-wrap gap-2" aria-label="Booking status filters">
             {([
               ["actionable", "Needs you"],
               ["upcoming", `Scheduled (${summary.upcomingJobs})`],
               ["follow_up", `Follow up (${summary.followUpsNeeded})`],
               ["completed", `Completed (${summary.completedJobs})`],
               ["cancelled", `Cancelled (${summary.cancelledJobs})`],
               ["all", "All history"],
             ] as Array<[BookingFilter, string]>).map(([value, label]) => (
               <Button key={value} size="sm" variant={bookingFilter === value ? "default" : "outline"}
                 aria-pressed={bookingFilter === value}
                 onClick={() => { setBookingFilter(value); setSearch(""); }}>
                 {label}
               </Button>
             ))}
           </div>
           <p className="text-xs text-slate-500">Past jobs you haven't closed out stay in Needs follow-up. Cancelled bookings are kept. “Completed” doesn't mean paid. Calendar drafts aren't saved until you save them in Google Calendar.</p>
         </div>

         {bookingsLoading ? (
           <p role="status" className="p-6 text-slate-600">Loading bookings…</p>
         ) : bookingsError && !bookingsUpdatedAt ? (
           <p role="alert" className="p-6 text-red-700">Couldn't load bookings. Check your access code and internet, then tap Refresh.</p>
         ) : filteredBookings.length === 0 ? (
           <div className="text-center py-20 bg-white rounded-xl border border-dashed border-slate-300">
             <div className="bg-slate-50 p-4 rounded-full w-fit mx-auto mb-4">
               <Inbox className="h-10 w-10 text-slate-400" />
             </div>
             <h3 className="text-lg font-bold text-slate-900">No bookings found</h3>
             <p className="text-slate-500 max-w-sm mx-auto mt-2">
               {search ? "Try a different name, phone number or booking #." : "New bookings show up here as soon as a customer books."}
             </p>
           </div>
         ) : (
           <div className="grid gap-4">
             {filteredBookings.map((booking: any) => {
               if (!booking || !booking.id) return null;
               const bucket = getBookingBucket(booking, now);
               const statusLabels: Record<string, string> = {
                 upcoming: "Scheduled",
                 in_progress: "In progress",
                 past_due: "Needs follow-up",
                 needs_review: "Review date/time",
                 completed: "Completed",
                 cancelled: "Cancelled",
               };
               const phoneDigits = String(booking.phone || "").replace(/\D/g, "");
               const normalizedPhone = phoneDigits.length === 10 ? `+1${phoneDigits}`
                 : phoneDigits.length === 11 && phoneDigits.startsWith("1") ? `+${phoneDigits}` : "";
               const isOpen = booking.status !== "cancelled" && booking.status !== "completed";
               const calendarDraft = bucket === "upcoming" || bucket === "in_progress" ? googleCalendarDraftUrl(booking) : null;
               const neverHappened = bucket === "cancelled" && booking.cancellationReason === NEVER_HAPPENED_REASON;
               const canMarkCompleted = isOpen && (bucket === "in_progress" || bucket === "past_due");

               return (
                 <Card key={booking.id} className="overflow-hidden hover:shadow-md transition-all border-slate-200">
                   <div className="p-6 flex flex-col md:flex-row gap-6 items-start md:items-center justify-between">
                     <div className="space-y-2">
                       <div className="flex flex-wrap items-center gap-3">
                         <span className="font-bold text-lg text-slate-900">{booking.name}</span>
                         <span className="text-xs text-slate-600">#{booking.id}</span>
                         <Badge
                           variant={bucket === "cancelled" ? "destructive" : "secondary"}
                           className={bucket === "upcoming" || bucket === "in_progress" ? "bg-blue-100 text-blue-800 hover:bg-blue-100" : bucket === "past_due" || bucket === "needs_review" ? "bg-amber-100 text-amber-900 hover:bg-amber-100" : ""}
                         >{statusLabels[bucket]}</Badge>
                         <span className="text-sm font-bold text-slate-600 bg-slate-100 px-2 py-0.5 rounded">
                           Estimate: {bookingEstimate(booking.pricingTotal) > 0 ? `$${bookingEstimate(booking.pricingTotal).toFixed(2)}` : "TBD"}
                         </span>
                       </div>
                       <div className="text-sm text-slate-500 flex flex-wrap gap-4">
                         <span className="flex items-center gap-1"><CalendarIcon className="h-4 w-4 text-blue-500"/> {bookingDateLabel(booking.preferredDate)}</span>
                         <span className="flex items-center gap-1"><Clock className="h-4 w-4 text-blue-500"/> {booking.appointmentTime} ({blockLabel(savedBlockMinutes(booking.pricingBreakdown))} saved)</span>
                         {needsSecondInstaller(booking.pricingBreakdown) ? <Badge className="bg-amber-100 text-amber-900 hover:bg-amber-100">Needs 2 people</Badge> : null}
                       </div>
                       <div className="text-xs text-slate-500 font-medium">
                         {bookingServiceLabel(booking.serviceType)} • {booking.streetAddress}, {booking.city}
                       </div>
                       {bucket === "past_due" ? (
                         <p className="text-xs text-amber-900">This job's time has passed. Did it get done? Tap Mark completed, Never happened, or Move.</p>
                       ) : null}
                       {neverHappened ? (
                         <p className="text-xs text-slate-600">Never happened. The customer wasn't messaged.</p>
                       ) : null}
                       {bucket === "needs_review" ? (
                         <p className="text-xs text-amber-900">Something looks off with the date or time. Check it before you go.</p>
                       ) : null}
                       {notificationQuery.isError ? null : <div className="space-y-2 text-xs" aria-live="polite">
                         <p className="font-semibold text-slate-600">Booking emails</p>
                         {["customer_email", "owner_email"].map(channel => {
                           const delivery = notificationQuery.data?.deliveries.find(row => row.bookingId === Number(booking.id) && row.channel === channel);
                           const labels: Record<string, string> = {
                             pending: "Not sent yet", sending: "Not sure it sent. Check your Sent folder",
                             accepted: "Sent", failed: "Didn't send", unknown: "Not sure it sent. Check your Sent folder",
                             suppressed: "Sending is switched off", not_configured: "Email isn't set up",
                           };
                           const who = channel === "customer_email" ? "customer" : "you";
                           return <div key={channel} className="flex flex-wrap items-center gap-2">
                             <span className={!delivery || delivery.status === "accepted" ? "text-slate-600" : "text-amber-900"}>
                               To {who}: {delivery ? labels[delivery.status] || "Not sure it sent. Check your Sent folder" : notificationQuery.isLoading ? "Checking…" : "No record (booked before tracking started)"}
                               {delivery && delivery.attempts > 1 ? ` (tried ${delivery.attempts}×)` : ""}
                             </span>
                             {delivery && bucket === "upcoming" && notificationRetryAllowed(delivery.status) ? (
                               <Button variant="outline" size="sm" disabled={retryNotification.isPending || notificationQuery.isFetching}
                                 aria-label={`Resend booking email to ${who} for booking ${booking.id}`}
                                 onClick={() => {
                                   if (window.confirm(`Resend the booking email to ${who === "you" ? "yourself" : booking.name || "the customer"}? This sends a real email.`)) retryNotification.mutate(delivery);
                                 }}>Resend</Button>
                             ) : null}
                             {delivery?.code && delivery.status !== "accepted" ? <details className="w-full text-slate-400"><summary className="cursor-pointer">Advanced Details</summary>Status: {delivery.status} · code: {delivery.code} · attempts: {delivery.attempts}</details> : null}
                           </div>;
                         })}
                       </div>}
                     </div>

                     <div className="flex flex-wrap gap-2 w-full md:w-auto">
                       {calendarDraft ? (
                         <Button asChild variant="outline" size="sm">
                           <a href={calendarDraft} target="_blank" rel="noopener noreferrer" aria-label="Open Google Calendar draft to review and save">
                             <CalendarIcon className="mr-2 h-4 w-4" /> Calendar draft
                           </a>
                         </Button>
                       ) : null}
                       {normalizedPhone && bucket !== "cancelled" ? (
                         <>
                           <Button asChild variant="outline" size="sm">
                             <a href={`tel:${normalizedPhone}`}>Call</a>
                           </Button>
                           <Button asChild variant="outline" size="sm">
                             <a href={`sms:${normalizedPhone}`}>Text</a>
                           </Button>
                         </>
                       ) : null}
                       {isOpen ? (
                         <Button variant="outline" size="sm"
                           className="border-blue-200 text-blue-700 hover:bg-blue-50"
                           onClick={() => setRescheduleBooking(booking)}>
                           <Edit className="h-4 w-4 mr-2" /> Move
                         </Button>
                       ) : null}
                       {canMarkCompleted ? (
                         <Button size="sm" disabled={statusMutation.isPending}
                           onClick={() => {
                             if (window.confirm("Mark this job done? This doesn't record payment or message the customer.")) {
                               statusMutation.mutate({ id: booking.id, status: "completed" });
                             }
                           }}>
                           Mark completed
                         </Button>
                       ) : null}
                       {bucket === "past_due" ? (
                         <Button variant="outline" size="sm" disabled={neverHappenedMutation.isPending}
                           onClick={() => {
                             if (window.confirm("Close this as never happened? It moves to Cancelled. We won't message the customer.")) {
                               neverHappenedMutation.mutate(booking.id);
                             }
                           }}>
                           Never happened
                         </Button>
                       ) : null}
                       {neverHappened ? (
                         <Button variant="outline" size="sm" disabled={statusMutation.isPending}
                           onClick={() => statusMutation.mutate({ id: booking.id, status: "active" })}>
                           Undo
                         </Button>
                       ) : null}
                       {bucket === "completed" ? (
                         <Button size="sm" asChild><Link href="/admin/today">Payment and review</Link></Button>
                       ) : null}
                       {bucket === "completed" ? (
                         <Button variant="outline" size="sm" disabled={statusMutation.isPending}
                           onClick={() => {
                             if (window.confirm("Reopen this job?")) {
                               statusMutation.mutate({ id: booking.id, status: "active" });
                             }
                           }}>
                           Reopen
                         </Button>
                       ) : null}
                       {isOpen ? (
                         <Button variant="ghost" size="sm"
                           disabled={cancelMutation.isPending}
                           className="text-red-600 hover:text-red-700 hover:bg-red-50"
                           onClick={() => {
                             if (window.confirm("Cancel this booking? We'll try to email the customer. The booking stays in your history.")) {
                               cancelMutation.mutate(booking.id);
                             }
                           }}>
                           <Trash2 className="h-4 w-4 mr-2" /> Cancel
                         </Button>
                       ) : null}
                     </div>
                   </div>
                 </Card>
               );
             })}
           </div>
         )}

         <div className="space-y-4">
           <div>
             <h2 className="text-2xl font-bold text-slate-900">Customers</h2>
             <p className="text-sm text-slate-500">Shows who agreed to get texts from you. Nothing is sent automatically.</p>
           </div>
           <div className="grid gap-3 md:grid-cols-5">
             {[
               { label: "Customers", value: crmStats.total },
               { label: "Email Opt-ins", value: crmStats.emailOptIns },
               { label: "OK to text about appointments", value: crmStats.transactionalSmsOptIns },
               { label: "OK to text deals", value: crmStats.smsOptIns },
               { label: "OK to send birthday messages", value: crmStats.birthdayOptIns },
             ].map((stat) => (
               <Card key={stat.label} className="border-slate-200 bg-white p-4">
                 <p className="text-xs font-bold uppercase tracking-wide text-slate-500">{stat.label}</p>
                 <p className="mt-1 text-2xl font-black text-slate-900">{stat.value}</p>
               </Card>
             ))}
           </div>
           {safeCustomers.length === 0 ? (
             <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-slate-500">
               Customers show up here after their first booking.
             </div>
           ) : (
             <div className="grid gap-3">
               {safeCustomers.map((customer: any) => (
                 <Card key={customer.id} className="border-slate-200 bg-white p-5 shadow-sm">
                   <div className="grid gap-5 lg:grid-cols-[1.2fr,1fr,1fr]">
                     <div className="space-y-2">
                       <p className="text-lg font-bold text-slate-900">{customer.name || "Unnamed contact"}</p>
                       <div className="grid gap-1 text-sm text-slate-600">
                         <p><span className="font-semibold text-slate-800">Phone:</span> {formatPhoneNumber(customer.phone)}</p>
                         <p><span className="font-semibold text-slate-800">Email:</span> {customer.email || "No email"}</p>
                         <p><span className="font-semibold text-slate-800">City/area:</span> {customer.cityArea || "Not provided"}</p>
                         <p><span className="font-semibold text-slate-800">Birthday:</span> {formatBirthday(customer.birthday)}</p>
                       </div>
                     </div>
                     <div className="space-y-2">
                       <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Permissions</p>
                       <div className="flex flex-wrap gap-2">
                         <Badge className={customer.emailMarketingOptIn ? "bg-green-100 text-green-700 hover:bg-green-100" : "bg-slate-100 text-slate-500 hover:bg-slate-100"}>Email {customer.emailMarketingOptIn ? "opt-in" : "no opt-in"}</Badge>
                         <Badge className={customer.transactionalSmsOptIn ? "bg-green-100 text-green-700 hover:bg-green-100" : "bg-slate-100 text-slate-500 hover:bg-slate-100"}>Appt SMS {customer.transactionalSmsOptIn ? "opt-in" : "no opt-in"}</Badge>
                         <Badge className={customer.smsMarketingOptIn ? "bg-green-100 text-green-700 hover:bg-green-100" : "bg-slate-100 text-slate-500 hover:bg-slate-100"}>Marketing SMS {customer.smsMarketingOptIn ? "opt-in" : "no opt-in"}</Badge>
                         <Badge className={customer.birthdayPromoOptIn ? "bg-green-100 text-green-700 hover:bg-green-100" : "bg-slate-100 text-slate-500 hover:bg-slate-100"}>Birthday {customer.birthdayPromoOptIn ? "opt-in" : "no opt-in"}</Badge>
                       </div>
                       <div className="grid gap-1 text-sm text-slate-600">
                         <p><span className="font-semibold text-slate-800">Can get texts:</span> {formatStatus(customer.smsReachableStatus)}</p>
                         <p><span className="font-semibold text-slate-800">Opted out of texts:</span> {formatCrmDate(customer.transactionalSmsOptOutAt)}</p>
                       </div>
                     </div>
                     <div className="space-y-2 text-sm text-slate-600">
                       <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Latest Booking</p>
                       <p><span className="font-semibold text-slate-800">Date:</span> {formatCrmDate(customer.latestBookingDate)}</p>
                       <p><span className="font-semibold text-slate-800">Service:</span> {customer.latestBookingService || "No service recorded"}</p>
                       <p><span className="font-semibold text-slate-800">Last text:</span> {customer.latestSmsStatus ? `${formatStatus(customer.latestSmsStatus)} (${formatStatus(customer.latestSmsMessageType)})` : "No SMS yet"}</p>
                     </div>
                   </div>
                 </Card>
               ))}
             </div>
           )}
         </div>
       </div>

       {rescheduleBooking && (
         <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-200">
           <div className="bg-white rounded-xl shadow-2xl w-full max-w-md animate-in zoom-in-95 duration-200 relative">
             <div className="px-6 py-4 border-b border-slate-100 flex justify-between items-center bg-slate-50 rounded-t-xl">
               <h3 className="font-bold text-lg text-slate-900">Reschedule Appointment</h3>
               <button onClick={() => setRescheduleBooking(null)} className="text-slate-400 hover:text-slate-600 transition-colors">
                 <X className="h-5 w-5" />
               </button>
             </div>
             <div className="p-6">
               <RescheduleForm booking={rescheduleBooking} onSubmit={(data: any) => rescheduleMutation.mutate(data)} />
             </div>
           </div>
         </div>
       )}
    </div>
  );
}

function getAdminTimeSlots(date?: Date) {
  if (!date) return [];
  const isWeekend = date.getDay() === 0 || date.getDay() === 6;
  if (!isWeekend) {
    return ["5:30 PM", "6:00 PM", "6:30 PM", "7:00 PM"];
  }

  const slots: string[] = [];
  for (let hour = 11; hour <= 19; hour += 1) {
    slots.push(format(new Date(2026, 0, 1, hour, 0), "h:mm a"));
    if (hour < 19) {
      slots.push(format(new Date(2026, 0, 1, hour, 30), "h:mm a"));
    }
  }
  return slots;
}

function RescheduleForm({ booking, onSubmit }: any) {
  const [date, setDate] = useState<Date | undefined>(() => {
    if (!booking?.preferredDate) return new Date();
    return new Date(booking.preferredDate + 'T12:00:00');
  });
  
  const initialSlots = getAdminTimeSlots(date);
  const [time, setTime] = useState(
    initialSlots.includes(booking?.appointmentTime) ? booking.appointmentTime : initialSlots[0] || "",
  );

  useEffect(() => {
    const validSlots = getAdminTimeSlots(date);
    if (!validSlots.includes(time)) {
      setTime(validSlots[0] || "");
    }
  }, [date, time]);

  const timeSlots = getAdminTimeSlots(date);

  return (
    <div className="space-y-6">
       <div className="border rounded-lg p-2 flex justify-center bg-white shadow-sm">
         <Calendar 
            mode="single" 
            selected={date} 
            onSelect={setDate}
            disabled={(d) => d < new Date(new Date().setHours(0,0,0,0))}
            className="rounded-md"
         />
       </div>
       <div className="space-y-2">
         <label className="text-sm font-bold text-slate-700">Select New Time</label>
         <div className="relative">
           <select 
             value={time} 
             onChange={(e) => setTime(e.target.value)}
             className="w-full h-11 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600 appearance-none cursor-pointer font-medium text-slate-700"
           >
              {timeSlots.map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
           </select>
           <ChevronDown className="absolute right-3 top-3.5 h-4 w-4 text-slate-400 pointer-events-none" />
         </div>
       </div>
       <Button className="w-full bg-blue-600 text-white hover:bg-blue-700 h-12 text-lg shadow-lg" onClick={() => {
         if(date && time && booking?.id) onSubmit({ id: booking.id, date: format(date, 'yyyy-MM-dd'), time });
       }}>
         Confirm New Time
       </Button>
    </div>
  )
}
