// Runtime configuration loaded before the app starts.
// In Docker/Kubernetes this file is replaced by the ConfigMap (k8s/configmap.yaml),
// so the same image works in every environment without rebuilding.
// Empty values fall back to the build-time VITE_* variables.
window.__APP_CONFIG__ = {
  apiBaseUrl: '',
  accountApiBaseUrl: '',
  transactionApiBaseUrl: '',
  environment: '',
};
