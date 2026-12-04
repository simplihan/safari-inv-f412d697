import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export function useRegistrationStatus() {
  return useQuery({ queryKey: ["registration-status"], queryFn: async () => {
    const { data, error } = await supabase.rpc("get_registration_enabled");
    if (error) throw new Error("Unable to check registration availability.");
    return data === true;
  }, refetchInterval: 15000, staleTime: 5000 });
}