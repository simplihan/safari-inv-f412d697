import { friendlyError } from "@/lib/friendly-error";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Trash2 } from "lucide-react";
import { useServerFn } from "@tanstack/react-start";
import { deleteOwnAccount } from "@/lib/users.functions";

export const Route = createFileRoute("/app/profile")({
  head: () => ({ meta: [
    { title: "Account & Settings — Break Pulse" },
    { name: "description", content: "Manage your Break Pulse profile, notifications, password and account." },
    { property: "og:title", content: "Account & Settings — Break Pulse" },
    { property: "og:description", content: "Manage your Break Pulse profile and account settings." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  component: Profile,
});

function Profile() {
  const { profile, refresh, isAdmin } = useAuth();
  const navigate = useNavigate();
  const deleteAccount = useServerFn(deleteOwnAccount);
  const [mobile, setMobile] = useState("");
  const [profileImage, setProfileImage] = useState("");
  const [pwd, setPwd] = useState("");
  const [notif, setNotif] = useState(true);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (profile) {
      setMobile(profile.mobile ?? "");
      setProfileImage(profile.profile_image ?? "");
      setNotif((profile as any).notif_enabled ?? true);
    }
  }, [profile]);

  if (!profile) return null;

  const saveInfo = async () => {
    const { error } = await supabase.from("profiles").update({ mobile, profile_image: profileImage, notif_enabled: notif } as any).eq("id", profile.id);
    if (error) return toast.error(friendlyError(error));
    toast.success("Profile updated"); refresh();
  };
  const changePwd = async () => {
    if (pwd.length < 6) return toast.error("Min 6 characters");
    const { error } = await supabase.auth.updateUser({ password: pwd });
    if (error) return toast.error(friendlyError(error));
    toast.success("Password changed"); setPwd("");
  };
  const removeAccount = async () => {
    setDeleting(true);
    try {
      await deleteAccount();
      await supabase.auth.signOut({ scope: "local" });
      localStorage.removeItem("loginAt");
      toast.success("Your account has been permanently deleted");
      navigate({ to: "/login" });
    } catch (e: any) {
      toast.error(friendlyError(e));
      setDeleting(false);
      setConfirmDelete(false);
    }
  };

  return (
    <div className="space-y-6 max-w-2xl">
      <h1 className="text-3xl font-bold tracking-tight">Account & settings</h1>
      <Card className="glass">
        <CardHeader><CardTitle>Account info</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center gap-4">
            <Avatar className="h-16 w-16">
              <AvatarImage src={profileImage} />
              <AvatarFallback className="gradient-primary text-primary-foreground">
                {profile.full_name.split(" ").map((n) => n[0]).slice(0, 2).join("")}
              </AvatarFallback>
            </Avatar>
            <div className="flex-1">
              <Label>Profile image URL</Label>
              <Input value={profileImage} onChange={(e) => setProfileImage(e.target.value)} placeholder="https://..." />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div><Label>Full name</Label><Input value={profile.full_name} disabled /></div>
            <div><Label>Employee Number</Label><Input value={profile.sgc_id ?? ""} disabled /></div>
            <div><Label>Email</Label><Input value={profile.email} disabled /></div>
            <div><Label>Department</Label><Input value={profile.department ?? ""} disabled /></div>
            <div><Label>Gender</Label><Input value={profile.gender ?? "Not specified"} disabled /></div>
            <div className="col-span-2"><Label>Mobile</Label><Input value={mobile} onChange={(e) => setMobile(e.target.value)} /></div>
          </div>
          <Button onClick={saveInfo} className="gradient-primary text-primary-foreground border-0">Save changes</Button>
        </CardContent>
      </Card>
      <Card className="glass">
        <CardHeader><CardTitle>Notifications</CardTitle></CardHeader>
        <CardContent className="flex items-center justify-between">
          <div>
            <p className="font-medium text-sm">Desktop notifications</p>
            <p className="text-xs text-muted-foreground">Get a Windows/macOS popup when you receive a new chat message.</p>
          </div>
          <Switch checked={notif} onCheckedChange={(v) => { setNotif(v); supabase.from("profiles").update({ notif_enabled: v } as any).eq("id", profile.id).then(refresh); }} />
        </CardContent>
      </Card>
      <Card className="glass">
        <CardHeader><CardTitle>Change password</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          <Input type="password" placeholder="New password" value={pwd} onChange={(e) => setPwd(e.target.value)} />
          <Button onClick={changePwd} variant="outline">Update password</Button>
        </CardContent>
      </Card>
      {!isAdmin && <Card className="border-destructive/60 bg-destructive/5">
        <CardHeader><CardTitle className="text-destructive">Delete account</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm text-muted-foreground">Permanently remove your account, activity, chats and login history. This cannot be undone.</p>
          <Button variant="outline" className="border-destructive text-destructive hover:bg-destructive/10 hover:text-destructive" onClick={() => setConfirmDelete(true)}>
            <Trash2 className="h-4 w-4 mr-2" /> Delete my account
          </Button>
        </CardContent>
      </Card>}
      <Dialog open={confirmDelete} onOpenChange={(open) => { if (!deleting) setConfirmDelete(open); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Permanently delete your account?</DialogTitle>
            <DialogDescription>Your account, activity, chats and login history will be removed. This cannot be undone.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" disabled={deleting} onClick={() => setConfirmDelete(false)}>Cancel</Button>
            <Button variant="destructive" disabled={deleting} onClick={removeAccount}>{deleting ? "Deleting…" : "Delete permanently"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
