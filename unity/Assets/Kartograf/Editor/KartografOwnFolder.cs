// Картограф → Unity: a folder that one import makes for itself. Assets of earlier imports are never looked for, changed or
// deleted: another scene, or an earlier copy of the map in this one, may still use them.
using System;
using System.Globalization;
using System.IO;
using UnityEditor;

namespace Kartograf.UnityImport
{
    public static class KOwnFolder
    {
        /// <returns>the path of a new empty folder whose name no other import can have</returns>
        public static string Make(string parent, string title)
        {
            string name = title + "_" + DateTime.Now.ToString("yyyyMMdd_HHmmss", CultureInfo.InvariantCulture) + "_" + Guid.NewGuid().ToString("N").Substring(0, 8);
            if (AssetDatabase.IsValidFolder(parent + "/" + name)) throw new IOException(KL.T("папка уже есть: ", "the folder exists already: ") + name);
            string path = AssetDatabase.GUIDToAssetPath(AssetDatabase.CreateFolder(parent, name));
            if (string.IsNullOrEmpty(path)) throw new IOException(KL.T("не удалось создать папку ", "could not make the folder ") + parent + "/" + name);
            return path;
        }
    }
}
