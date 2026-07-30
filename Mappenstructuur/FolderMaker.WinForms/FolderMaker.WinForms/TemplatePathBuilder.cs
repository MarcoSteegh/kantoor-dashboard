using System.Globalization;

namespace FolderMaker.WinForms;

internal static class TemplatePathBuilder
{
    public static IEnumerable<string> ExpandTemplatePaths(IEnumerable<string?> templatePaths, int startYear, int endYear)
    {
        for (var year = startYear; year <= endYear; year++)
        {
            foreach (var raw in templatePaths)
            {
                if (string.IsNullOrWhiteSpace(raw))
                {
                    continue;
                }

                yield return raw.Replace("{year}", year.ToString(CultureInfo.InvariantCulture));
            }
        }
    }

    public static bool TryBuildSafeTargetPath(string basePath, string relativeTemplatePath, out string fullPath)
    {
        fullPath = string.Empty;

        if (string.IsNullOrWhiteSpace(relativeTemplatePath) || Path.IsPathRooted(relativeTemplatePath))
        {
            return false;
        }

        var normalizedBase = Path.GetFullPath(basePath)
            .TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar);
        var candidate = Path.GetFullPath(Path.Combine(normalizedBase, relativeTemplatePath));
        var comparison = OperatingSystem.IsWindows() ? StringComparison.OrdinalIgnoreCase : StringComparison.Ordinal;

        if (!candidate.StartsWith(normalizedBase + Path.DirectorySeparatorChar, comparison) &&
            !string.Equals(candidate, normalizedBase, comparison))
        {
            return false;
        }

        fullPath = candidate;
        return true;
    }
}
