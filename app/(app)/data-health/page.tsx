import { guardedPage } from "@/components/page-guard";
import View from "./view";

export default async function Page() {
  return guardedPage("/data-health", () => <View />);
}
