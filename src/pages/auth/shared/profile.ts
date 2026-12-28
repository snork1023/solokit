import type { User } from "@supabase/supabase-js";
import { supabase } from "../../../lib/supabase";
import type { Profile } from "../../../types/database";

export const MAX_DISPLAY_NAME_LENGTH = 20;

export function hasEmailIdentity(user: User): boolean {
  return (
    user.app_metadata.provider === "email" ||
    user.app_metadata.providers?.includes("email") === true ||
    user.identities?.some((identity) => identity.provider === "email") === true
  );
}

export async function loadOrCreateProfile(user: User): Promise<Profile> {
  const { data: existingProfile, error: loadError } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .maybeSingle();
  if (loadError) throw loadError;
  if (existingProfile) return existingProfile;

  const metadataName =
    user.user_metadata.display_name ?? user.user_metadata.full_name ?? null;
  const normalizedMetadataName = typeof metadataName === "string" ? metadataName.trim() : "";
  const displayName = normalizedMetadataName && normalizedMetadataName.length <= MAX_DISPLAY_NAME_LENGTH
    ? normalizedMetadataName
    : null;
  const avatarUrl =
    typeof user.user_metadata.avatar_url === "string"
      ? user.user_metadata.avatar_url
      : null;
  const { data: createdProfile, error: createError } = await supabase
    .from("profiles")
    .insert({
      id: user.id,
      display_name: displayName,
      avatar_url: avatarUrl,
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
