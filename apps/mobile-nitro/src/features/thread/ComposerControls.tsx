import { Text, View } from "nitro-ui-renderer";

import { ActivityIndicator } from "../../ui/ActivityIndicator.tsx";
import { Icon } from "../../ui/Icon.tsx";
import { Pressable } from "../../ui/Pressable.tsx";
import { useTheme } from "../../ui/theme.ts";

export const ROUND_BUTTON_SIZE = 44;

export function RoundButton(props: {
  readonly icon: string;
  readonly onPress: () => void;
  readonly filled: boolean;
  readonly large?: boolean;
  readonly enabled?: boolean;
  /** A spinner in place of the icon; presses do nothing. */
  readonly busy?: boolean;
  readonly tone?: "danger";
  /** A native menu over the button, opened by a long press. */
  readonly menu?: React.ReactNode;
}) {
  const theme = useTheme();
  const busy = props.busy === true;
  const enabled = (props.enabled ?? true) && !busy;
  const danger = props.tone === "danger";
  const sendSize = props.large ? 42 : 30;
  const sendIconSize = props.large ? 19 : 15;
  const iconSize = props.large ? 20 : 18;
  return (
    <Pressable
      onPress={() => {
        if (enabled) props.onPress();
      }}
      layout={{
        width: props.filled && props.large ? 52 : ROUND_BUTTON_SIZE,
        height: ROUND_BUTTON_SIZE,
        justifyContent: "center",
        alignItems: "center",
      }}
    >
      {props.filled ? (
        <View
          layout={{
            width: sendSize,
            height: sendSize,
            justifyContent: "center",
            alignItems: "center",
          }}
          style={{
            background:
              !enabled && !busy
                ? theme.composerSendDisabled
                : danger
                  ? theme.dangerBackground
                  : theme.primary,
            cornerRadius: sendSize / 2,
          }}
        >
          {busy ? (
            <ActivityIndicator layout={{ width: sendIconSize, height: sendIconSize }} />
          ) : (
            <Icon
              name={props.icon}
              size={sendIconSize}
              color={!enabled ? theme.tertiary : danger ? theme.danger : theme.primaryForeground}
            />
          )}
        </View>
      ) : busy ? (
        <ActivityIndicator layout={{ width: iconSize, height: iconSize }} />
      ) : (
        <Icon
          name={props.icon}
          size={iconSize}
          color={enabled ? theme.foreground : theme.tertiary}
        />
      )}
      {props.menu}
    </Pressable>
  );
}

/** A line above the composer, as apps/mobile's floating notices; `onDismiss` adds its close button. */
export function ComposerNotice(props: {
  readonly icon: string;
  readonly text: string;
  readonly detail?: string;
  readonly tone?: "danger";
  readonly onDismiss?: () => void;
}) {
  const theme = useTheme();
  const color = props.tone === "danger" ? theme.danger : theme.muted;
  return (
    <View
      layout={{
        flexDirection: "row",
        alignItems: "center",
        gap: 8,
        paddingLeft: 16,
        paddingRight: props.onDismiss ? 4 : 16,
      }}
    >
      <Icon name={props.icon} size={12} color={color} />
      <View layout={{ flex: 1, gap: 2, paddingTop: 4, paddingBottom: 4 }}>
        <Text fontSize={12} color={color}>
          {props.text}
        </Text>
        {props.detail ? (
          <Text fontSize={11} color={theme.tertiary} numberOfLines={2}>
            {props.detail}
          </Text>
        ) : null}
      </View>
      {props.onDismiss ? (
        <Pressable
          onPress={props.onDismiss}
          layout={{ width: 32, height: 32, justifyContent: "center", alignItems: "center" }}
        >
          <Icon name="xmark" size={11} color={theme.secondary} />
        </Pressable>
      ) : null}
    </View>
  );
}
