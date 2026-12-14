{{- define "ghost.name" -}}
{{- .Chart.Name | trunc 63 | trimSuffix "-" -}}
{{- end -}}

{{- define "ghost.fullname" -}}
{{- if contains .Chart.Name .Release.Name -}}
{{- .Release.Name | trunc 63 | trimSuffix "-" -}}
{{- else -}}
{{- printf "%s-%s" .Release.Name .Chart.Name | trunc 63 | trimSuffix "-" -}}
{{- end -}}
{{- end -}}

{{- define "ghost.labels" -}}
helm.sh/chart: {{ printf "%s-%s" .Chart.Name .Chart.Version }}
app.kubernetes.io/name: {{ include "ghost.name" . }}
app.kubernetes.io/instance: {{ .Release.Name }}
app.kubernetes.io/version: {{ .Chart.AppVersion | quote }}
app.kubernetes.io/managed-by: {{ .Release.Service }}
{{- end -}}

{{- define "ghost.selectorLabels" -}}
app.kubernetes.io/name: {{ include "ghost.name" . }}
app.kubernetes.io/instance: {{ .Release.Name }}
app.kubernetes.io/component: ghost
{{- end -}}

{{- define "ghost.mysql.selectorLabels" -}}
app.kubernetes.io/name: {{ include "ghost.name" . }}
app.kubernetes.io/instance: {{ .Release.Name }}
app.kubernetes.io/component: mysql
{{- end -}}

{{- define "ghost.mysql.fullname" -}}
{{- printf "%s-mysql" (include "ghost.fullname" .) | trunc 63 | trimSuffix "-" -}}
{{- end -}}

{{- define "ghost.secretName" -}}
{{- include "ghost.fullname" . -}}
{{- end -}}

{{/* A value kept across upgrades: the given one, else the one already in the Secret, else random */}}
{{- define "ghost.persistentSecretValue" -}}
{{- $existing := lookup "v1" "Secret" .ctx.Release.Namespace (include "ghost.secretName" .ctx) -}}
{{- if .value -}}
{{- .value | b64enc -}}
{{- else if and $existing (index $existing.data .key) -}}
{{- index $existing.data .key -}}
{{- else -}}
{{- randAlphaNum 40 | b64enc -}}
{{- end -}}
{{- end -}}

{{- define "ghost.db.host" -}}
{{- if .Values.mysql.enabled -}}{{ include "ghost.mysql.fullname" . }}{{- else -}}{{ required "externalDatabase.host is required when mysql.enabled=false" .Values.externalDatabase.host }}{{- end -}}
{{- end -}}

{{- define "ghost.db.port" -}}
{{- if .Values.mysql.enabled -}}3306{{- else -}}{{ .Values.externalDatabase.port }}{{- end -}}
{{- end -}}

{{- define "ghost.db.user" -}}
{{- if .Values.mysql.enabled -}}root{{- else -}}{{ .Values.externalDatabase.user }}{{- end -}}
{{- end -}}

{{- define "ghost.db.name" -}}
{{- if .Values.mysql.enabled -}}{{ .Values.mysql.database }}{{- else -}}{{ .Values.externalDatabase.database }}{{- end -}}
{{- end -}}

{{- define "ghost.db.passwordSecret" -}}
{{- if and (not .Values.mysql.enabled) .Values.externalDatabase.existingSecret -}}{{ .Values.externalDatabase.existingSecret }}{{- else -}}{{ include "ghost.secretName" . }}{{- end -}}
{{- end -}}

{{- define "ghost.db.passwordKey" -}}
{{- if and (not .Values.mysql.enabled) .Values.externalDatabase.existingSecret -}}{{ .Values.externalDatabase.existingSecretPasswordKey }}{{- else -}}db-password{{- end -}}
{{- end -}}

{{- define "ghost.mail.userKey" -}}
{{- if .Values.mail.existingSecret -}}{{ .Values.mail.existingSecretUserKey }}{{- else -}}smtp-user{{- end -}}
{{- end -}}

{{- define "ghost.mail.passwordKey" -}}
{{- if .Values.mail.existingSecret -}}{{ .Values.mail.existingSecretPasswordKey }}{{- else -}}smtp-password{{- end -}}
{{- end -}}

{{- define "ghost.mail.secret" -}}
{{- if .Values.mail.existingSecret -}}{{ .Values.mail.existingSecret }}{{- else -}}{{ include "ghost.secretName" . }}{{- end -}}
{{- end -}}

{{/* Health check request; behind TLS termination Ghost redirects plain http unless told it was https */}}
{{- define "ghost.probeRequest" -}}
path: /ghost/api/admin/site/
port: http
{{- if hasPrefix "https://" .Values.url }}
httpHeaders:
  - name: X-Forwarded-Proto
    value: https
{{- end }}
{{- end -}}
