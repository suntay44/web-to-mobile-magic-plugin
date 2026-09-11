import { Text } from 'react-native';
export default function Home({ ready }: { ready: boolean }) {
  if (!ready) return null;
  return <Text>Ready</Text>;
}
