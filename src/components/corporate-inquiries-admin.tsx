import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2, Mail, MessageCircle } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export function CorporateInquiriesAdmin() {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ["corporate-inquiries"],
    queryFn: async () => {
      const { data, error } = await supabase.from("corporate_inquiries").select("*").order("created_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
    refetchInterval: 30_000,
  });

  const updateStatus = async (id: string, status: string) => {
    const { error } = await supabase.from("corporate_inquiries").update({ status, updated_at: new Date().toISOString() }).eq("id", id);
    if (error) return toast.error("Unable to update inquiry status.");
    toast.success("Inquiry status updated.");
    await queryClient.invalidateQueries({ queryKey: ["corporate-inquiries"] });
  };

  if (query.isPending) return <p className="py-8 text-center text-sm text-muted-foreground">Loading corporate inquiries?</p>;
  if (query.isError) return <div className="glass rounded-xl p-5"><p className="text-sm text-destructive">Unable to load inquiries. Check admin access and try again.</p><Button variant="outline" size="sm" className="mt-3" onClick={() => void query.refetch()}>Retry</Button></div>;

  return <div className="space-y-4">
    <div><h2 className="text-lg font-semibold tracking-tight">Corporate inquiries</h2><p className="text-sm text-muted-foreground">{query.data.length} saved {query.data.length === 1 ? "inquiry" : "inquiries"}</p></div>
    {query.data.length ? <ul className="space-y-3">{query.data.map((inquiry) => {
      const whatsappDigits = inquiry.whatsapp.replace(/\D/g, "");
      return <li key={inquiry.id} className="glass rounded-2xl p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0"><h3 className="flex items-center gap-2 font-semibold"><Building2 className="h-4 w-4 shrink-0 text-primary" /><span className="break-words">{inquiry.company_name}</span></h3><p className="mt-1 text-sm text-muted-foreground">{inquiry.contact_name} ? {inquiry.expected_users} users ? {new Date(inquiry.created_at).toLocaleString()}</p></div>
          <Badge variant={inquiry.status === "new" ? "default" : inquiry.status === "contacted" ? "secondary" : "outline"} className="rounded-full capitalize">{inquiry.status}</Badge>
        </div>
        <div className="mt-3 grid gap-1 text-sm sm:grid-cols-2">
          <a href={`mailto:${encodeURIComponent(inquiry.email)}`} className="flex min-w-0 items-center gap-2 break-all text-primary hover:underline"><Mail className="h-4 w-4 shrink-0" />{inquiry.email}</a>
          <a href={`https://wa.me/${whatsappDigits}`} target="_blank" rel="noreferrer" className="flex items-center gap-2 text-primary hover:underline"><MessageCircle className="h-4 w-4 shrink-0" />WhatsApp Reply ? {inquiry.whatsapp}</a>
        </div>
        <p className="mt-3 whitespace-pre-wrap break-words rounded-xl border border-border bg-background/40 p-3 text-sm">{inquiry.message}</p>
        <div className="mt-3 flex items-center gap-2"><span className="text-xs text-muted-foreground">Status</span><Select value={inquiry.status} onValueChange={(status) => void updateStatus(inquiry.id, status)}><SelectTrigger className="h-9 w-36"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="new">New</SelectItem><SelectItem value="contacted">Contacted</SelectItem><SelectItem value="closed">Closed</SelectItem></SelectContent></Select></div>
      </li>;
    })}</ul> : <div className="glass rounded-xl p-8 text-center"><Building2 className="mx-auto h-8 w-8 text-muted-foreground" /><p className="mt-3 font-medium">No corporate inquiries yet</p><p className="mt-1 text-sm text-muted-foreground">New company submissions will appear here.</p></div>}
  </div>;
}
