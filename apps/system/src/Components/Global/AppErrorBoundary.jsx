import React from "react";
import { t } from "../../i18n/I18nContext";

// A crash anywhere below shows a short Hebrew screen with a reload button,
// never a blank page. `reload` is for tests; it defaults to a page reload.
export default class AppErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error, info) {
    console.error("AppErrorBoundary caught:", error, info);
  }

  handleReset = () => {
    this.setState({ hasError: false });
    (this.props.reload || (() => window.location.reload()))();
  };

  render() {
    if (!this.state.hasError) return this.props.children;
    return (
      <div role="alert" style={{ padding: 24, textAlign: "center" }} dir="rtl">
        <h2>{t("common.errors.crashTitle")}</h2>
        <p>{t("common.errors.crashText")}</p>
        <button type="button" onClick={this.handleReset}>{t("common.errors.reload")}</button>
      </div>
    );
  }
}
