<script setup lang="ts">
import { allows } from './access';
import { ref } from 'vue';
import {
  cloneMouseConfiguration,
  cloneProfileSettings,
  createDefaultProfileSettings,
  validateMouseConfiguration,
} from '@gx-gaming/mouse-model';
import type { MouseCapabilities, MouseConfiguration } from '@gx-gaming/mouse-model';

const props = defineProps<{
  capabilities: MouseCapabilities;
  configuration: MouseConfiguration;
}>();

const emit = defineEmits<{
  update: [configuration: MouseConfiguration];
  reset: [scope: string];
}>();

const importMessage = ref('');
const createId = (): string => {
  let id = 1;
  while (props.configuration.profiles.some((p) => p.id === `profile-${id}`)) id++;
  return `profile-${id}`;
};

const updateProfiles = (configuration: MouseConfiguration): void => {
  emit('update', cloneMouseConfiguration(configuration));
};

const activateProfile = (profileId: string): void => {
  updateProfiles({ ...props.configuration, activeProfileId: profileId });
};

const renameProfile = (profileId: string, name: string): void => {
  updateProfiles({
    ...props.configuration,
    profiles: props.configuration.profiles.map((profile) =>
      profile.id === profileId
        ? { ...profile, name: name.trim().length ? name : profile.name }
        : profile,
    ),
  });
};

const duplicateProfile = (profileId: string): void => {
  if (props.configuration.profiles.length >= props.capabilities.profileCount) return;
  const source = props.configuration.profiles.find(({ id }) => id === profileId);
  if (!source) return;
  const id = createId();
  updateProfiles({
    ...props.configuration,
    activeProfileId: id,
    profiles: [
      ...props.configuration.profiles,
      { id, name: `${source.name} Copy`, settings: cloneProfileSettings(source.settings) },
    ],
  });
};

const deleteProfile = (profileId: string): void => {
  if (props.configuration.profiles.length <= 1) return;
  const profiles = props.configuration.profiles.filter(({ id }) => id !== profileId);
  updateProfiles({
    ...props.configuration,
    profiles,
    activeProfileId:
      props.configuration.activeProfileId === profileId
        ? profiles[0]!.id
        : props.configuration.activeProfileId,
  });
};

const resetProfile = (profileId: string): void => {
  if (props.capabilities.access) {
    emit('reset', profileId);
    return;
  }
  const defaultRate = props.capabilities.reportRates.includes(1000)
    ? 1000
    : (props.capabilities.reportRates[0] ?? 125);
  updateProfiles({
    ...props.configuration,
    profiles: props.configuration.profiles.map((profile) =>
      profile.id === profileId
        ? {
            ...profile,
            settings: createDefaultProfileSettings(props.capabilities, defaultRate),
          }
        : profile,
    ),
  });
};

const exportProfiles = (): void => {
  const payload = JSON.stringify(
    { schema: 'gx-mouse-profile', version: 1, configuration: props.configuration },
    null,
    2,
  );
  const url = URL.createObjectURL(new Blob([payload], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'gx-mouse-profiles.json';
  link.click();
  URL.revokeObjectURL(url);
};

const importProfiles = async (event: Event): Promise<void> => {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) return;
  importMessage.value = '';
  try {
    const parsed = JSON.parse(await file.text()) as unknown;
    const envelope = parsed as { schema?: unknown; version?: unknown; configuration?: unknown };
    if (!envelope || envelope.schema !== 'gx-mouse-profile' || envelope.version !== 1) {
      throw new Error('Unsupported profile file.');
    }
    validateMouseConfiguration(envelope.configuration, props.capabilities);
    updateProfiles(envelope.configuration);
    importMessage.value = 'PROFILE FILE IMPORTED · REVIEW AND SAVE TO DEVICE';
  } catch (error) {
    importMessage.value = error instanceof Error ? error.message.toUpperCase() : 'IMPORT FAILED';
  } finally {
    input.value = '';
  }
};

const eventValue = (event: Event): string => (event.target as HTMLInputElement).value;
</script>

<template>
  <div class="mouse-panel">
    <div class="mouse-panel__intro">
      <div>
        <span class="mouse-panel__eyebrow">05 / PROFILES</span>
        <h3>{{ capabilities.access ? 'RAM Profiles' : 'Onboard memory' }}</h3>
      </div>
      <p>
        {{ configuration.profiles.length }} / {{ capabilities.profileCount }} SLOTS ·
        {{ (capabilities.onboardStorageBytes / 1024).toFixed(0) }} KB STORAGE
      </p>
    </div>

    <p v-if="!allows(capabilities, 'profiles', 0)" role="note">未查询 · 本地测试输入</p>
    <div class="profile-grid">
      <article
        v-for="(profile, index) in configuration.profiles"
        :key="profile.id"
        class="profile-card"
        :class="{ 'is-active': profile.id === configuration.activeProfileId }"
      >
        <div class="profile-card__header">
          <span>{{ (index + 1).toString().padStart(2, '0') }}</span>
          <strong>{{ profile.id === configuration.activeProfileId ? 'ACTIVE' : 'ONBOARD' }}</strong>
        </div>
        <input
          class="profile-card__name"
          type="text"
          :disabled="!allows(capabilities, 'profiles', 2)"
          :value="profile.name"
          :aria-label="`Profile ${index + 1} name`"
          @change="renameProfile(profile.id, eventValue($event))"
        />
        <div class="profile-card__meta">
          <span>{{ profile.settings.cpiStages.length }} CPI STAGES</span>
          <span
            >{{
              profile.settings.reportRate >= 1000
                ? `${profile.settings.reportRate / 1000}K`
                : profile.settings.reportRate
            }}
            HZ</span
          >
          <span>{{ profile.settings.lighting.effect.toUpperCase() }} RGB</span>
        </div>
        <div class="profile-card__actions">
          <button
            class="mouse-button"
            type="button"
            :disabled="
              !allows(capabilities, 'profiles', 4) || profile.id === configuration.activeProfileId
            "
            @click="activateProfile(profile.id)"
          >
            ACTIVATE
          </button>
          <button
            class="mouse-button"
            type="button"
            :disabled="!allows(capabilities, 'profiles', 1) || !allows(capabilities, 'profiles', 4)"
            @click="duplicateProfile(profile.id)"
          >
            COPY
          </button>
          <button
            class="mouse-button"
            type="button"
            :disabled="!allows(capabilities, 'profiles', 5)"
            @click="resetProfile(profile.id)"
          >
            RESET
          </button>
          <button
            class="mouse-button mouse-button--danger"
            type="button"
            :disabled="!allows(capabilities, 'profiles', 3) || configuration.profiles.length <= 1"
            @click="deleteProfile(profile.id)"
          >
            DELETE
          </button>
        </div>
      </article>

      <button
        class="profile-add"
        type="button"
        :disabled="
          !allows(capabilities, 'profiles', 1) ||
          !allows(capabilities, 'profiles', 4) ||
          configuration.profiles.length >= capabilities.profileCount
        "
        @click="duplicateProfile(configuration.activeProfileId)"
      >
        <span>＋</span>
        ADD FROM ACTIVE PROFILE
      </button>
    </div>

    <div v-if="!capabilities.access" class="profile-transfer">
      <div>
        <span class="mouse-card__label">PORTABLE CONFIGURATION</span>
        <p>Export or import all profiles, macros and bindings as a versioned JSON package.</p>
      </div>
      <div class="mouse-actions">
        <button class="mouse-button" type="button" @click="exportProfiles">EXPORT JSON</button>
        <label class="mouse-button import-button">
          IMPORT JSON
          <input type="file" accept="application/json,.json" @change="importProfiles" />
        </label>
      </div>
    </div>
    <p v-if="importMessage" class="import-message" role="status">{{ importMessage }}</p>
  </div>
</template>

<style scoped>
.profile-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
  gap: 12px;
}

.profile-card,
.profile-add {
  min-height: 240px;
  padding: 20px;
  border: 1px solid var(--gx-border);
  border-radius: var(--gx-radius-medium);
  background: #0e0e0e;
}

.profile-card.is-active {
  border-color: #555;
  box-shadow: inset 0 2px 0 var(--gx-status-ready);
}

.profile-card__header {
  display: flex;
  justify-content: space-between;
  color: var(--gx-text-muted);
  font-family: var(--gx-font-mono);
  font-size: 0.58rem;
  letter-spacing: 0.1em;
}

.profile-card.is-active .profile-card__header strong {
  color: var(--gx-status-ready);
}

.profile-card__name {
  width: 100%;
  margin: 30px 0 20px;
  padding: 0 0 8px;
  border: 0;
  border-bottom: 1px solid #353535;
  outline: 0;
  background: transparent;
  color: var(--gx-text-primary);
  font-size: 1.25rem;
  font-weight: 550;
}

.profile-card__meta {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 12px;
  color: var(--gx-text-muted);
  font-family: var(--gx-font-mono);
  font-size: 0.56rem;
}

.profile-card__actions {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 6px;
  margin-top: 24px;
}

.profile-add {
  display: grid;
  place-items: center;
  align-content: center;
  gap: 12px;
  border-style: dashed;
  color: var(--gx-text-muted);
  font-family: var(--gx-font-mono);
  font-size: 0.64rem;
  letter-spacing: 0.08em;
}

.profile-add span {
  font-size: 1.4rem;
}

.profile-transfer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 24px;
  padding: 20px;
  border: 1px solid var(--gx-border);
  border-radius: var(--gx-radius-medium);
  background: #101010;
}

.profile-transfer p {
  margin: 7px 0 0;
  color: var(--gx-text-muted);
  font-size: 0.72rem;
}

.import-button {
  display: grid;
  place-items: center;
  cursor: pointer;
}

.import-button input {
  display: none;
}

.import-message {
  margin: 0;
  color: var(--gx-status-ready);
  font-family: var(--gx-font-mono);
  font-size: 0.62rem;
  letter-spacing: 0.08em;
}

@media (max-width: 680px) {
  .profile-transfer {
    align-items: flex-start;
    flex-direction: column;
  }
}
</style>
