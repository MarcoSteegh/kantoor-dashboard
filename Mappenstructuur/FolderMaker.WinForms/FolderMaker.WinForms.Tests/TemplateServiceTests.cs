using System.Text.Json;

namespace FolderMaker.WinForms.Tests;

public class TemplateServiceTests
{
    [Fact]
    public void GetTemplate_UsesUserTemplateWhenPresent()
    {
        var userPath = Path.Combine(Path.GetTempPath(), $"template_user_{Guid.NewGuid():N}.json");
        var defaultPath = Path.Combine(Path.GetTempPath(), $"template_default_{Guid.NewGuid():N}.json");

        var userContent = JsonSerializer.Serialize(new Dictionary<string, string[]>
        {
            [TemplateService.BusinessProfile] = new[] { "{year}/UserBusiness" }
        });
        var defaultContent = JsonSerializer.Serialize(new Dictionary<string, string[]>
        {
            [TemplateService.BusinessProfile] = new[] { "{year}/DefaultBusiness" }
        });

        File.WriteAllText(userPath, userContent);
        File.WriteAllText(defaultPath, defaultContent);

        var service = new TemplateService(userPath, defaultPath);
        var result = service.GetTemplate(TemplateService.BusinessProfile);

        Assert.Contains("{year}/UserBusiness", result.Paths);
        Assert.DoesNotContain("{year}/DefaultBusiness", result.Paths);
    }

    [Fact]
    public void GetTemplate_FallsBackToDefaultTemplateWhenUserTemplateMissing()
    {
        var userPath = Path.Combine(Path.GetTempPath(), $"template_user_{Guid.NewGuid():N}.json");
        var defaultPath = Path.Combine(Path.GetTempPath(), $"template_default_{Guid.NewGuid():N}.json");

        var defaultContent = JsonSerializer.Serialize(new Dictionary<string, string[]>
        {
            [TemplateService.BusinessProfile] = new[] { "{year}/DefaultBusiness" }
        });
        File.WriteAllText(defaultPath, defaultContent);

        var service = new TemplateService(userPath, defaultPath);
        var result = service.GetTemplate(TemplateService.BusinessProfile);

        Assert.Contains("{year}/DefaultBusiness", result.Paths);
        Assert.NotNull(result.WarningMessage);
    }

    [Fact]
    public void GetTemplate_ProfilePrivate_UsesPrivateTemplateFromObject()
    {
        var path = Path.Combine(Path.GetTempPath(), $"template_{Guid.NewGuid():N}.json");
        var content = JsonSerializer.Serialize(new Dictionary<string, string[]>
        {
            [TemplateService.BusinessProfile] = new[] { "{year}/Business" },
            [TemplateService.PrivateProfile] = new[] { "{year}/Private" }
        });
        File.WriteAllText(path, content);

        var service = new TemplateService(path);
        var result = service.GetTemplate(TemplateService.PrivateProfile);

        Assert.Contains("{year}/Private", result.Paths);
        Assert.DoesNotContain("{year}/Business", result.Paths);
        Assert.Null(result.WarningMessage);
    }

    [Fact]
    public void GetTemplate_ProfilePrivate_WithLegacyArray_FallsBackWithWarning()
    {
        var path = Path.Combine(Path.GetTempPath(), $"template_{Guid.NewGuid():N}.json");
        var content = JsonSerializer.Serialize(new[] { "{year}/Legacy" });
        File.WriteAllText(path, content);

        var service = new TemplateService(path);
        var result = service.GetTemplate(TemplateService.PrivateProfile);

        Assert.NotEmpty(result.Paths);
        Assert.Contains(result.Paths, p => p.StartsWith("{year}/I", StringComparison.OrdinalIgnoreCase));
        Assert.NotNull(result.WarningMessage);
    }

    [Fact]
    public void TryValidateUserTemplateJson_ReturnsFalse_ForInvalidJson()
    {
        var userPath = Path.Combine(Path.GetTempPath(), $"template_user_{Guid.NewGuid():N}.json");
        var defaultPath = Path.Combine(Path.GetTempPath(), $"template_default_{Guid.NewGuid():N}.json");
        File.WriteAllText(userPath, "{ invalid json");
        File.WriteAllText(defaultPath, "{}");

        var service = new TemplateService(userPath, defaultPath);

        var valid = service.TryValidateUserTemplateJson(out var errorMessage);

        Assert.False(valid);
        Assert.False(string.IsNullOrWhiteSpace(errorMessage));
    }

    [Fact]
    public void TryValidateUserTemplateJson_ReturnsTrue_ForValidJson()
    {
        var userPath = Path.Combine(Path.GetTempPath(), $"template_user_{Guid.NewGuid():N}.json");
        var defaultPath = Path.Combine(Path.GetTempPath(), $"template_default_{Guid.NewGuid():N}.json");
        File.WriteAllText(userPath, "{}");
        File.WriteAllText(defaultPath, "{}");

        var service = new TemplateService(userPath, defaultPath);

        var valid = service.TryValidateUserTemplateJson(out var errorMessage);

        Assert.True(valid);
        Assert.Null(errorMessage);
    }

    [Fact]
    public void TryFormatUserTemplateJson_ReturnsTrue_ForValidJsonAndWritesIndentedContent()
    {
        var userPath = Path.Combine(Path.GetTempPath(), $"template_user_{Guid.NewGuid():N}.json");
        var defaultPath = Path.Combine(Path.GetTempPath(), $"template_default_{Guid.NewGuid():N}.json");
        File.WriteAllText(userPath, "{\"business\":[\"{year}/A\"]}");
        File.WriteAllText(defaultPath, "{}");

        var service = new TemplateService(userPath, defaultPath);

        var success = service.TryFormatUserTemplateJson(out var message);

        Assert.True(success);
        Assert.Contains("geformatteerd", message, StringComparison.OrdinalIgnoreCase);

        var content = File.ReadAllText(userPath);
        Assert.Contains(Environment.NewLine, content);
        Assert.Contains("  \"business\"", content, StringComparison.Ordinal);
    }

    [Fact]
    public void TryFormatUserTemplateJson_ReturnsFalse_ForInvalidJson()
    {
        var userPath = Path.Combine(Path.GetTempPath(), $"template_user_{Guid.NewGuid():N}.json");
        var defaultPath = Path.Combine(Path.GetTempPath(), $"template_default_{Guid.NewGuid():N}.json");
        File.WriteAllText(userPath, "{ invalid json");
        File.WriteAllText(defaultPath, "{}");

        var service = new TemplateService(userPath, defaultPath);

        var success = service.TryFormatUserTemplateJson(out var message);

        Assert.False(success);
        Assert.Contains("mislukt", message, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public void TryWriteSampleUserTemplate_WritesSampleContent()
    {
        var userPath = Path.Combine(Path.GetTempPath(), $"template_user_{Guid.NewGuid():N}.json");
        var defaultPath = Path.Combine(Path.GetTempPath(), $"template_default_{Guid.NewGuid():N}.json");
        File.WriteAllText(defaultPath, "{}");

        var service = new TemplateService(userPath, defaultPath);

        var success = service.TryWriteSampleUserTemplate(out var message, overwriteExisting: true);

        Assert.True(success);
        Assert.Contains("Voorbeeldtemplate", message, StringComparison.OrdinalIgnoreCase);

        var content = File.ReadAllText(userPath);
        Assert.Contains("\"business\"", content, StringComparison.Ordinal);
        Assert.Contains("\"private\"", content, StringComparison.Ordinal);
    }

    [Fact]
    public void TryWriteSampleUserTemplate_DoesNotOverwrite_WhenOverwriteFalse()
    {
        var userPath = Path.Combine(Path.GetTempPath(), $"template_user_{Guid.NewGuid():N}.json");
        var defaultPath = Path.Combine(Path.GetTempPath(), $"template_default_{Guid.NewGuid():N}.json");
        File.WriteAllText(userPath, "{\"business\":[\"{year}/Original\"]}");
        File.WriteAllText(defaultPath, "{}");

        var service = new TemplateService(userPath, defaultPath);

        var success = service.TryWriteSampleUserTemplate(out var message, overwriteExisting: false);

        Assert.False(success);
        Assert.Contains("niet overschreven", message, StringComparison.OrdinalIgnoreCase);
        Assert.Contains("Original", File.ReadAllText(userPath), StringComparison.Ordinal);
    }

    [Fact]
    public void TryCreateUserTemplateBackup_CreatesBackupFile()
    {
        var userPath = Path.Combine(Path.GetTempPath(), $"template_user_{Guid.NewGuid():N}.json");
        var defaultPath = Path.Combine(Path.GetTempPath(), $"template_default_{Guid.NewGuid():N}.json");
        var originalContent = "{\"business\":[\"{year}/Original\"]}";
        File.WriteAllText(userPath, originalContent);
        File.WriteAllText(defaultPath, "{}");

        var service = new TemplateService(userPath, defaultPath);

        var success = service.TryCreateUserTemplateBackup(out var message, out var backupPath);

        Assert.True(success);
        Assert.Contains("Backup", message, StringComparison.OrdinalIgnoreCase);
        Assert.False(string.IsNullOrWhiteSpace(backupPath));
        Assert.True(File.Exists(backupPath));
        Assert.Equal(originalContent, File.ReadAllText(backupPath));
    }

    [Fact]
    public void TryCreateUserTemplateBackup_ReturnsFalse_WhenTemplateMissing()
    {
        var userPath = Path.Combine(Path.GetTempPath(), $"template_user_{Guid.NewGuid():N}.json");
        var defaultPath = Path.Combine(Path.GetTempPath(), $"template_default_{Guid.NewGuid():N}.json");
        File.WriteAllText(defaultPath, "{}");

        var service = new TemplateService(userPath, defaultPath);

        var success = service.TryCreateUserTemplateBackup(out var message, out var backupPath);

        Assert.False(success);
        Assert.Contains("Geen persoonlijke template", message, StringComparison.OrdinalIgnoreCase);
        Assert.Null(backupPath);
    }
}
