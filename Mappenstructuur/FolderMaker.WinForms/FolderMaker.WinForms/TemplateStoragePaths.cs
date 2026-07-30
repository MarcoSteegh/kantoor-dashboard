namespace FolderMaker.WinForms;

internal static class TemplateStoragePaths
{
    public static string GetDefaultTemplatePath()
    {
        return Path.Combine(AppContext.BaseDirectory, "template.json");
    }

    public static string GetUserTemplatePath()
    {
        var appData = Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData);
        return Path.Combine(appData, "Fisc-Account", "FolderMaker", "template.user.json");
    }
}
