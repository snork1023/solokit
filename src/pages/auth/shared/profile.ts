import type { User } from "@supabase/supabase-js";
import { supabase } from "../../../lib/supabase";
import type { Profile } from "../../../types/database";

export const MAX_DISPLAY_NAME_LENGTH = 20;

export function getProfileDisplayName(user: User): string | null {
  for (const candidate of [
    user.user_metadata.display_name,
    user.user_metadata.full_name,
    user.user_metadata.name,
    user.user_metadata.user_name,
  ]) {
    const name = typeof candidate === "string" ? candidate.trim() : "";
    if (name && name.length <= MAX_DISPLAY_NAME_LENGTH) return name;
  }
  return null;
}

export async function loadOrCreateProfile(user: User): Promise<Profile> {
  const { data: existingProfile, error: loadError } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .maybeSingle();
  if (loadError) throw loadError;
  if (existingProfile) return existingProfile;

  const displayName = getProfileDisplayName(user);
  const { data: createdProfile, error: createError } = await supabase
    .from("profiles")
    .insert({
      id: user.id,
      display_name: displayName,
    })
    .select("*")
    .single();
  if (createError) {
    if (createError.code === "23505") {
      const { data: racedProfile, error: reloadError } = await supabase
        .from("profiles")
        .select("*")
        .eq("id", user.id)
        .single();
      if (reloadError) throw reloadError;
      return racedProfile;
    }
    throw createError;
  }
  return createdProfile;
}

export function notifyProfileUpdated(): void {
  window.dispatchEvent(new Event("solokit-profile-updated"));
}
