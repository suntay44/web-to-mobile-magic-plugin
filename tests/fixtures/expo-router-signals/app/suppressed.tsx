import { Text } from 'react-native';
// @ts-ignore: this intentionally reproduces the scanner's old co-occurrence heuristic
const example = globalThis.example;
export default function Screen({ visible }: { visible: boolean }) {
  if (!visible) return null;
  return <Text>{example}</Text>;
}
