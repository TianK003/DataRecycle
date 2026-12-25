import * as Haptics from 'expo-haptics';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import {
  type Choices,
  MOBILE_GB_CHOICES,
  nothingToGive,
  SHELF_GB_CHOICES,
  WIFI_GB_CHOICES,
} from '../domain/causes';
import { BYTES_PER_GB, gbToBytes } from '../domain/units';
import { colors } from '../theme';
import { ChoiceRow } from './Controls';
import { Icon } from './Icon';
import { Sheet } from './Sheet';

type Props = { value: Choices; onChange: (choices: Choices) => void };

const allowance = (gb: number) => (gb === 0 ? 'Off' : `${gb} GB`);

/** How much Loop may give in a month, and when that month starts. */
export function Allowances({ value, onChange }: Props) {
  return (
    <>
      <ChoiceRow
        title="Mobile data a month"
        choices={MOBILE_GB_CHOICES}
        value={value.mobileBytes / BYTES_PER_GB}
        format={allowance}
        onChange={(gb) => onChange({ ...value, mobileBytes: gbToBytes(gb) })}
      />
      <View>
        <ChoiceRow
          title="Wi-Fi a month"
          choices={WIFI_GB_CHOICES}
          value={value.wifiBytes / BYTES_PER_GB}
          format={allowance}
          onChange={(gb) => onChange({ ...value, wifiBytes: gbToBytes(gb) })}
        />
        {/* Always mounted: screen readers are more likely to announce what appears inside a live region.
            Not collapsable: Android would otherwise leave out this View, and the live region with it. */}
        <View accessibilityLiveRegion="polite" collapsable={false}>
          {nothingToGive(value) && (
            <Text style={styles.warning}>Both are off, so Loop has nothing to give. Pick an amount for at least one.</Text>
          )}
        </View>
      </View>
      <RenewalDay day={value.renewalDay} onChange={(renewalDay) => onChange({ ...value, renewalDay })} />
    </>
  );
}

export const ShelfSize = ({ value, onChange }: Props) => (
  <ChoiceRow
    title="Library shelf"
    hint="How much storage the library's files may take up."
    choices={SHELF_GB_CHOICES}
    value={value.shelfBytes / BYTES_PER_GB}
    format={(gb) => `${gb} GB`}
    onChange={(gb) => onChange({ ...value, shelfBytes: gbToBytes(gb) })}
  />
);

const DAYS = Array.from({ length: 31 }, (_, i) => i + 1);

/** Thirty-one chips would push everything else off the screen, so they are in a sheet. */
function RenewalDay({ day, onChange }: { day: number; onChange: (day: number) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <View style={styles.group}>
      <Text style={styles.title}>Renewal day</Text>
      <Text style={styles.hint}>
        Both allowances start again on this day of the month, or on the last day of a shorter month. Your carrier can tell
        you when your data renews.
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Renewal day: Day ${day}`}
        accessibilityHint="Lets you pick another day"
        onPress={() => setOpen(true)}
        style={styles.day}
      >
        <Text style={styles.dayText}>Day {day}</Text>
        <Icon name="next" size={18} />
      </Pressable>
      {open && (
        <Sheet title="On which day does your data renew?" onClose={() => setOpen(false)}>
          <View style={styles.days} accessibilityRole="radiogroup" accessibilityLabel="Renewal day">
            {DAYS.map((choice) => (
              <Pressable
                key={choice}
                accessibilityRole="radio"
                accessibilityState={{ checked: choice === day }}
                onPress={() => {
                  void Haptics.selectionAsync();
                  onChange(choice);
                  setOpen(false);
                }}
                style={[styles.choice, choice === day && styles.chosen]}
              >
                <Text style={styles.dayText}>{choice}</Text>
              </Pressable>
            ))}
          </View>
        </Sheet>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  group: { gap: 8, alignItems: 'flex-start' },
  title: { fontSize: 17, fontWeight: '700', color: colors.ink },
  hint: { fontSize: 14, color: colors.muted },
  warning: { marginTop: 12, fontSize: 16, fontWeight: '600', color: '#B3261E' },
  day: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 48,
    paddingLeft: 20,
    paddingRight: 14,
    borderRadius: 24,
    borderWidth: 2,
    borderColor: colors.track,
    backgroundColor: colors.card,
  },
  dayText: { fontSize: 16, fontWeight: '600', color: colors.ink },
  days: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 6 },
  choice: {
    minWidth: 48,
    minHeight: 48,
    paddingHorizontal: 4,
    borderRadius: 24,
    borderWidth: 2,
    borderColor: colors.track,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chosen: { borderColor: colors.mintDark, backgroundColor: colors.mint },
});
